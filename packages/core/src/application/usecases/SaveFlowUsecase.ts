import { flowSchema } from '@anvil/sdk';
import type { Flow } from '@anvil/sdk';
import { FLOW_REJECTED, FLOW_SAVED } from '../../domain/FactType';
import { FLOW_SOURCE } from '../../domain/SourceRegistry';
import type { CapabilityRegistryPort } from '../ports/adapters/CapabilityRegistryPort';
import type { FlowRevisionStatus, FlowStorePort } from '../ports/adapters/FlowStorePort';
import type { SaveFlowInput, SaveFlowPort, SaveFlowResult } from '../ports/usecases/SaveFlowPort';
import type { EventBus } from '../services/EventBus';

// A binding is a path over incoming data — "$input.modelRef": a $ head, then path segments.
const BINDING_PATTERN = /^\$[a-zA-Z0-9_.-]+$/;

const CRON_FIELD_BOUNDS: readonly (readonly [number, number])[] = [
  [0, 59], // minute
  [0, 23], // hour
  [1, 31], // day of month
  [1, 12], // month
  [0, 7], // day of week
];

export class SaveFlowUsecase implements SaveFlowPort {
  readonly #store: FlowStorePort;
  readonly #registry: CapabilityRegistryPort;
  readonly #bus: EventBus;

  constructor(deps: {
    store: FlowStorePort;
    registry: CapabilityRegistryPort;
    bus: EventBus;
  }) {
    this.#store = deps.store;
    this.#registry = deps.registry;
    this.#bus = deps.bus;
  }

  async saveFlow(input: SaveFlowInput): Promise<SaveFlowResult> {
    const parsed = flowSchema.safeParse(input.flow);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]?.message ?? 'unknown problem';
      return this.#reject(
        input,
        this.#flowIdOf(input.flow),
        `flow document failed its schema: ${issue}`,
      );
    }
    const flow = parsed.data;
    const problem = this.#firstProblem(flow);
    if (problem) {
      return this.#reject(input, flow.id, problem);
    }

    const status: FlowRevisionStatus = input.author === 'agent' ? 'proposed' : 'active';
    const revision = await this.#store.appendRevision({ flow, status, author: input.author });
    const existing = await this.#store.findHead(flow.id);
    if (existing?.revisionId === revision.revisionId) {
      // Content already at the head: nothing to write, and a re-save must not move the head.
      return { status: 'noop', revision, head: existing };
    }
    const head = await this.#store.setHead({
      flowId: flow.id,
      revisionId: revision.revisionId,
      status: revision.status,
    });
    await this.#bus.emit({
      type: FLOW_SAVED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload: { flowId: flow.id, revisionId: revision.revisionId },
    });
    return { status: 'saved', revision, head };
  }

  // The first reason this flow cannot be stored, or undefined when the graph is sound.
  #firstProblem(flow: Flow): string | undefined {
    const nodeIds = new Set<string>();
    for (const node of flow.nodes) {
      nodeIds.add(node.id);
      if ((node.capability === undefined) === (node.binding === undefined)) {
        return `node "${node.id}" must declare exactly one of capability or binding`;
      }
      if (node.binding !== undefined && !BINDING_PATTERN.test(node.binding)) {
        return `node "${node.id}" has a malformed binding "${node.binding}": expected a path like "$input.modelRef"`;
      }
      if (node.capability !== undefined && !this.#registry.get(node.capability)) {
        return `node "${node.id}" references unknown capability "${node.capability}"`;
      }
    }
    for (const edge of flow.edges) {
      if (!nodeIds.has(edge.from.node)) {
        return `edge references undeclared node "${edge.from.node}"`;
      }
      if (!nodeIds.has(edge.to.node)) {
        return `edge references undeclared node "${edge.to.node}"`;
      }
    }
    if (flow.trigger.kind === 'cron') {
      const problem = this.#cronProblem(flow.trigger.cron);
      if (problem) {
        return `trigger has an invalid cron expression "${flow.trigger.cron}": ${problem}`;
      }
    }
    return undefined;
  }

  #cronProblem(expression: string): string | undefined {
    const fields = expression.trim().split(/\s+/);
    if (fields.length !== 5) {
      return `expected 5 fields (minute hour day-of-month month day-of-week), got ${fields.length}`;
    }
    for (const [index, field] of fields.entries()) {
      const bounds = CRON_FIELD_BOUNDS[index] ?? [0, 59];
      if (!this.#cronFieldIsValid(field, bounds[0], bounds[1])) {
        return `field ${index + 1} ("${field}") is out of range`;
      }
    }
    return undefined;
  }

  #cronFieldIsValid(field: string, min: number, max: number): boolean {
    for (const part of field.split(',')) {
      const [range, step] = part.split('/');
      if (step !== undefined && !/^\d+$/.test(step)) {
        return false;
      }
      if (range === '*' || range === undefined) {
        continue;
      }
      const match = /^(\d+)(?:-(\d+))?$/.exec(range);
      if (!match) {
        return false;
      }
      const from = Number(match[1]);
      const to = match[2] === undefined ? from : Number(match[2]);
      if (from < min || to > max || to < from) {
        return false;
      }
    }
    return true;
  }

  #flowIdOf(candidate: unknown): string {
    if (typeof candidate === 'object' && candidate !== null && 'id' in candidate) {
      return typeof candidate.id === 'string' ? candidate.id : '';
    }
    return '';
  }

  async #reject(input: SaveFlowInput, flowId: string, reason: string): Promise<SaveFlowResult> {
    await this.#bus.emit({
      type: FLOW_REJECTED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload: { flowId, reason },
    });
    return { status: 'rejected', reason };
  }
}
