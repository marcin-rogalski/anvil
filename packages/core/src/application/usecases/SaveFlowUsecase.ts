import { flowSchema } from '@anvil/sdk';
import type { Flow } from '@anvil/sdk';
import type { ApprovalOrigin, ApprovalRequest } from '../../domain/ApprovalRequest';
import { CRON_FIELD_BOUNDS } from '../../domain/CronFields';
import { FLOW_REJECTED, FLOW_SAVED } from '../../domain/FactType';
import { FLOW_SOURCE } from '../../domain/SourceRegistry';
import type {
  FlowRevision,
  FlowRevisionStatus,
  FlowStorePort,
} from '../ports/adapters/FlowStorePort';
import type { SaveFlowInput, SaveFlowPort, SaveFlowResult } from '../ports/usecases/SaveFlowPort';
import type { ApprovalGateService } from '../services/ApprovalGateService';
import type { EventBus } from '../services/EventBus';
import type { FlowGraphService } from '../services/FlowGraphService';

export class SaveFlowUsecase implements SaveFlowPort {
  readonly #store: FlowStorePort;
  readonly #graph: FlowGraphService;
  readonly #bus: EventBus;
  readonly #gate: ApprovalGateService;

  constructor(deps: {
    store: FlowStorePort;
    graph: FlowGraphService;
    bus: EventBus;
    gate: ApprovalGateService;
  }) {
    this.#store = deps.store;
    this.#graph = deps.graph;
    this.#bus = deps.bus;
    this.#gate = deps.gate;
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
    const problem =
      this.#graph.findProblem(flow) ??
      this.#triggerProblem(flow) ??
      (await this.#routeProblem(flow));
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
    const payload: Record<string, unknown> = {
      flowId: flow.id,
      revisionId: revision.revisionId,
    };
    if (input.extensionId !== undefined) {
      payload.extensionId = input.extensionId;
    }
    await this.#bus.emit({
      type: FLOW_SAVED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload,
    });
    const approval = await this.#proposeActivation(flow, revision, input.origin, input.traceId);
    return approval === undefined
      ? { status: 'saved', revision, head }
      : { status: 'saved', revision, head, approvalId: approval.id, expiresAt: approval.expiresAt };
  }

  // The agent's save writes its proposal; the approval is the human's decision to let it
  // fire. A human origin executes straight through the gate, and a re-save that moves
  // nothing proposes nothing — the pending approval, if one exists, already covers the head.
  async #proposeActivation(
    flow: Flow,
    revision: FlowRevision,
    origin: ApprovalOrigin | undefined,
    traceId: string,
  ): Promise<ApprovalRequest | undefined> {
    if (origin === undefined || origin.kind !== 'agent') return undefined;
    const decision = await this.#gate.route('flow.activate', origin);
    if (decision.action !== 'propose') return undefined;
    return this.#gate.propose({
      subject: { kind: 'flowRevision', flowId: flow.id, revisionId: revision.revisionId },
      operationId: 'flow.activate',
      operationClass: decision.operationClass,
      origin,
      payloadSnapshot: { revisionId: revision.revisionId },
      traceId,
    });
  }

  // The trigger's own rules the schema cannot express; the graph belongs to FlowGraphService.
  #triggerProblem(flow: Flow): string | undefined {
    const trigger = flow.trigger;
    if (trigger.kind === 'cron') {
      const problem = this.#cronProblem(trigger.cron);
      if (problem) {
        return `trigger has an invalid cron expression "${trigger.cron}": ${problem}`;
      }
      return this.#tzProblem(trigger.tz);
    }
    if (trigger.kind === 'once') {
      if (Number.isNaN(Date.parse(trigger.once))) {
        return `trigger has an unparseable instant "${trigger.once}"`;
      }
      return this.#tzProblem(trigger.tz);
    }
    return undefined;
  }

  // A route is owned by one active flow; a save claiming an owned route fails here, before
  // anything is written, so the route table never has to choose between two active flows.
  async #routeProblem(flow: Flow): Promise<string | undefined> {
    if (flow.trigger.kind !== 'http') {
      return undefined;
    }
    const { method, path } = flow.trigger;
    for (const head of await this.#store.listHeads({ status: 'active' })) {
      if (head.flowId === flow.id) {
        continue;
      }
      const revision = await this.#store.getRevision(head.revisionId);
      const trigger = revision?.content.trigger;
      if (trigger?.kind === 'http' && trigger.method === method && trigger.path === path) {
        return `trigger claims ${method} ${path}, already owned by active flow "${head.flowId}"`;
      }
    }
    return undefined;
  }

  #cronProblem(expression: string): string | undefined {
    const fields = expression.trim().split(/\s+/);
    if (fields.length !== 5 && fields.length !== 6) {
      return (
        `expected 5 fields (minute hour day-of-month month day-of-week) ` +
        `or 6 (second first), got ${fields.length}`
      );
    }
    const bounds = fields.length === 6 ? CRON_FIELD_BOUNDS : CRON_FIELD_BOUNDS.slice(1);
    for (const [index, field] of fields.entries()) {
      const [min, max] = bounds[index] ?? [0, 59];
      if (!this.#cronFieldIsValid(field, min, max)) {
        return `field ${index + 1} ("${field}") is out of range`;
      }
    }
    return undefined;
  }

  #tzProblem(tz: string | undefined): string | undefined {
    if (tz === undefined) {
      return undefined;
    }
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
    } catch {
      return `trigger names an unknown timezone "${tz}"`;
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
