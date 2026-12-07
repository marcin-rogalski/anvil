import { randomUUID } from 'node:crypto';
import type { Flow, FlowNode } from '@anvil/sdk';
import type { Fact } from '../../domain/Fact';
import {
  FLOW_RUN_CANCELLED,
  FLOW_RUN_COMPLETED,
  FLOW_RUN_FAILED,
  FLOW_RUN_STARTED,
  NODE_FAILED,
  NODE_FINISHED,
  NODE_STARTED,
} from '../../domain/FactType';
import type { FlowRun, FlowRunStatus } from '../../domain/FlowRun';
import { FLOW_SOURCE } from '../../domain/SourceRegistry';
import type { FlowStorePort } from '../ports/adapters/FlowStorePort';
import type {
  InvokeCapabilityInput,
  InvokeCapabilityPort,
} from '../ports/usecases/InvokeCapabilityPort';
import type {
  StartFlowRunInput,
  StartFlowRunPort,
  StartFlowRunResult,
} from '../ports/usecases/StartFlowRunPort';
import { Blackboard } from '../services/Blackboard';
import type { EventBus } from '../services/EventBus';
import type { FlowGraphService } from '../services/FlowGraphService';
import type { RunRegistry } from '../services/RunRegistry';
import type { StreamRegistry } from '../services/StreamRegistry';

interface RunIdentity {
  readonly runId: string;
  readonly traceId: string;
  readonly flowId: string;
  readonly revisionId: string;
  readonly startedAt: string;
}

// Everything one run's node loop shares: the graph, the outputs so far, the run's one
// blackboard, and the signal a cancellation fires.
interface RunExecution {
  readonly identity: RunIdentity;
  readonly flow: Flow;
  readonly outputs: Map<string, unknown>;
  readonly blackboard: Blackboard;
  readonly controller: AbortController;
  readonly triggerFact: Fact | undefined;
  lastCompletedNodeId: string | undefined;
}

type NodeOutcome =
  | { readonly status: 'finished'; readonly output: unknown }
  | { readonly status: 'failed'; readonly error: string };

export class StartFlowRunUsecase implements StartFlowRunPort {
  // Bounded attempts keep a persistently failing node from holding a run open forever.
  private static readonly maxNodeAttempts = 3;
  private static readonly retryBackoffMs = 100;

  readonly #store: FlowStorePort;
  readonly #graph: FlowGraphService;
  readonly #bus: EventBus;
  readonly #runs: RunRegistry;
  readonly #invoke: InvokeCapabilityPort;
  readonly #streams: StreamRegistry;

  constructor(deps: {
    store: FlowStorePort;
    graph: FlowGraphService;
    bus: EventBus;
    runs: RunRegistry;
    invokeCapability: InvokeCapabilityPort;
    streams: StreamRegistry;
  }) {
    this.#store = deps.store;
    this.#graph = deps.graph;
    this.#bus = deps.bus;
    this.#runs = deps.runs;
    this.#invoke = deps.invokeCapability;
    this.#streams = deps.streams;
  }

  async startFlowRun(input: StartFlowRunInput): Promise<StartFlowRunResult> {
    const head = await this.#store.findHead(input.flowId);
    if (!head) {
      return { status: 'rejected', reason: 'unknownFlow' };
    }
    if (head.status !== 'active') {
      return { status: 'rejected', reason: 'flowNotActive' };
    }
    const revision = await this.#store.getRevision(head.revisionId);
    if (!revision) {
      return { status: 'rejected', reason: 'missingRevision' };
    }
    const flow = revision.content;
    const identity: RunIdentity = {
      runId: randomUUID(),
      // The run belongs to its trigger's trace: one turn is one waterfall.
      traceId: input.fact?.traceId ?? randomUUID(),
      flowId: flow.id,
      revisionId: revision.revisionId,
      startedAt: new Date().toISOString(),
    };
    const controller = new AbortController();
    this.#runs.register(identity.runId, identity.flowId, controller);
    await this.#emitFact(identity, FLOW_RUN_STARTED.type, {
      flowId: identity.flowId,
      revisionId: identity.revisionId,
      runId: identity.runId,
    });

    // The run is open before validation: a graph that cannot run fails as a run the log
    // shows as started, so the waterfall carries the failure instead of losing it.
    const problem = this.#graph.findProblem(flow);
    if (problem !== undefined) {
      return this.#closeFailed(identity, '', problem);
    }
    const order = this.#graph.executionOrder(flow);
    if (order === undefined) {
      // findProblem already rejects cycles, so this branch is unreachable while that holds.
      return this.#closeFailed(
        identity,
        '',
        'the graph has a cycle; its nodes have no dependency order',
      );
    }
    const execution: RunExecution = {
      identity,
      flow,
      outputs: new Map(),
      blackboard: new Blackboard(),
      controller,
      triggerFact: input.fact,
      lastCompletedNodeId: undefined,
    };
    // Streams die with the run that owns them: the registry writes each terminal fact with
    // the partial that arrived, while the producer's own IO stops through ctx.signal.
    controller.signal.addEventListener('abort', () => {
      const raw = controller.signal.reason;
      const reason = typeof raw === 'string' && raw !== '' ? raw : 'run cancelled';
      void this.#streams.cancelStreamsForTrace(identity.traceId, reason).catch((error: unknown) => {
        console.error("anvil: cancelling a run's streams failed", error);
      });
    });
    for (const node of order) {
      if (controller.signal.aborted) {
        return this.#closeCancelled(execution);
      }
      const outcome = await this.#runNode(execution, node);
      if (outcome.status === 'failed') {
        if (controller.signal.aborted) {
          // A cancellation racing the node wins: the run is dead by decision, not failure.
          return this.#closeCancelled(execution);
        }
        return this.#closeFailed(identity, node.id, outcome.error);
      }
      execution.outputs.set(node.id, outcome.output);
      execution.lastCompletedNodeId = node.id;
    }
    if (controller.signal.aborted) {
      return this.#closeCancelled(execution);
    }
    return this.#closeCompleted(identity);
  }

  async #runNode(execution: RunExecution, node: FlowNode): Promise<NodeOutcome> {
    const { identity } = execution;
    const incoming = this.#incomingDataFor(node, execution);
    let capabilityId = node.capability;
    if (node.binding !== undefined) {
      const resolved = this.#resolveBinding(node.binding, incoming, execution.triggerFact);
      if (typeof resolved !== 'string' || resolved === '') {
        return this.#failNode(
          identity,
          node,
          `binding "${node.binding}" resolved to no capability id`,
        );
      }
      capabilityId = resolved;
    }
    if (capabilityId === undefined) {
      // Unreachable for a graph that passed validation: every node declares a source.
      return this.#failNode(identity, node, `node "${node.id}" declares no capability`);
    }
    await this.#emitFact(identity, NODE_STARTED.type, {
      runId: identity.runId,
      nodeId: node.id,
      capabilityId,
    });
    const invocation: InvokeCapabilityInput = {
      capabilityId,
      input: incoming,
      traceId: identity.traceId,
      grantedPermissions: [],
      blackboard: execution.blackboard,
      signal: execution.controller.signal,
      triggerFact: execution.triggerFact,
    };
    let result = await this.#invoke.invokeCapability(invocation);
    let attempt = 0;
    while (
      result.status !== 'invoked' &&
      node.onError === 'retry' &&
      attempt < StartFlowRunUsecase.maxNodeAttempts - 1
    ) {
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, StartFlowRunUsecase.retryBackoffMs));
      result = await this.#invoke.invokeCapability(invocation);
    }
    if (result.status !== 'invoked') {
      const base =
        result.status === 'rejected'
          ? `the gate rejected the invocation: ${result.reason}`
          : result.error;
      const error =
        node.onError === 'errorEdge'
          ? `error edges are not executable yet; the invocation failed: ${base}`
          : base;
      await this.#emitFact(identity, NODE_FAILED.type, {
        runId: identity.runId,
        nodeId: node.id,
        capabilityId,
        error,
      });
      return { status: 'failed', error };
    }
    await this.#emitFact(identity, NODE_FINISHED.type, {
      runId: identity.runId,
      nodeId: node.id,
      capabilityId,
    });
    return { status: 'finished', output: result.output };
  }

  // A node's incoming data: its params, then every inbound edge's delivered value under the
  // field the edge names. A node with no inbound edge receives its params alone.
  #incomingDataFor(node: FlowNode, execution: RunExecution): Record<string, unknown> {
    const incoming: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node.params ?? {})) {
      incoming[key] = value;
    }
    for (const edge of execution.flow.edges) {
      if (edge.to.node !== node.id) {
        continue;
      }
      const produced = execution.outputs.get(edge.from.node);
      incoming[edge.to.input] =
        edge.from.output === undefined ? produced : this.#walkPath(produced, [edge.from.output]);
    }
    return incoming;
  }

  // A binding is a path: "$input.modelRef" walks the node's incoming data, "$fact.payload.x"
  // the triggering fact. A manual run has no fact, so "$fact..." resolves to nothing.
  #resolveBinding(
    binding: string,
    incoming: Record<string, unknown>,
    triggerFact: Fact | undefined,
  ): unknown {
    const segments = binding.slice(1).split('.');
    const root = segments[0];
    const rest = segments.slice(1);
    if (root === 'input') {
      return this.#walkPath(incoming, rest);
    }
    if (root === 'fact') {
      return triggerFact === undefined ? undefined : this.#walkPath(triggerFact, rest);
    }
    return undefined;
  }

  #walkPath(value: unknown, segments: readonly string[]): unknown {
    let current: unknown = value;
    for (const segment of segments) {
      if (typeof current !== 'object' || current === null || !(segment in current)) {
        return undefined;
      }
      current = (current as Record<string, unknown>)[segment];
    }
    return current;
  }

  async #failNode(identity: RunIdentity, node: FlowNode, error: string): Promise<NodeOutcome> {
    await this.#emitFact(identity, NODE_FAILED.type, {
      runId: identity.runId,
      nodeId: node.id,
      error,
    });
    return { status: 'failed', error };
  }

  async #closeCompleted(identity: RunIdentity): Promise<StartFlowRunResult> {
    await this.#emitFact(identity, FLOW_RUN_COMPLETED.type, {
      flowId: identity.flowId,
      revisionId: identity.revisionId,
      runId: identity.runId,
    });
    this.#runs.complete(identity.runId);
    return { status: 'completed', run: this.#flowRunOf(identity, 'completed') };
  }

  async #closeFailed(
    identity: RunIdentity,
    nodeId: string,
    error: string,
  ): Promise<StartFlowRunResult> {
    await this.#emitFact(identity, FLOW_RUN_FAILED.type, {
      flowId: identity.flowId,
      revisionId: identity.revisionId,
      runId: identity.runId,
      nodeId,
      error,
    });
    this.#runs.complete(identity.runId);
    return { status: 'failed', run: this.#flowRunOf(identity, 'failed'), error };
  }

  async #closeCancelled(execution: RunExecution): Promise<StartFlowRunResult> {
    const { identity, controller, lastCompletedNodeId } = execution;
    const payload: Record<string, unknown> = {
      flowId: identity.flowId,
      revisionId: identity.revisionId,
      runId: identity.runId,
    };
    const reason = controller.signal.reason;
    if (typeof reason === 'string') {
      payload.reason = reason;
    }
    if (lastCompletedNodeId !== undefined) {
      payload.lastCompletedNodeId = lastCompletedNodeId;
    }
    await this.#emitFact(identity, FLOW_RUN_CANCELLED.type, payload);
    this.#runs.complete(identity.runId);
    return { status: 'cancelled', run: this.#flowRunOf(identity, 'cancelled') };
  }

  #flowRunOf(identity: RunIdentity, status: FlowRunStatus): FlowRun {
    return {
      runId: identity.runId,
      traceId: identity.traceId,
      flowId: identity.flowId,
      revisionId: identity.revisionId,
      status,
      startedAt: identity.startedAt,
    };
  }

  async #emitFact(
    identity: RunIdentity,
    type: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.#bus.emit({
      type,
      source: FLOW_SOURCE,
      traceId: identity.traceId,
      spanId: identity.runId,
      payload,
    });
  }
}
