import { randomUUID } from 'node:crypto';
import { SCHEDULE_FIRED } from '../../domain/FactType';
import { SCHEDULER_SOURCE } from '../../domain/SourceRegistry';
import type { FlowStorePort } from '../ports/adapters/FlowStorePort';
import type {
  RunScheduleNowInput,
  RunScheduleNowPort,
  RunScheduleNowResult,
} from '../ports/usecases/RunScheduleNowPort';
import type { EventBus } from '../services/EventBus';

export class RunScheduleNowUsecase implements RunScheduleNowPort {
  readonly #store: FlowStorePort;
  readonly #bus: EventBus;

  constructor(deps: { store: FlowStorePort; bus: EventBus }) {
    this.#store = deps.store;
    this.#bus = deps.bus;
  }

  // The manual fire rides the same fact as a tick: the consumer cannot tell them apart,
  // so the overlap guard and the run path are identical by construction.
  async runScheduleNow(input: RunScheduleNowInput): Promise<RunScheduleNowResult> {
    const head = await this.#store.findHead(input.flowId);
    if (!head) {
      return { status: 'rejected', reason: 'unknownFlow' };
    }
    if (head.status !== 'active') {
      return { status: 'rejected', reason: 'flowNotActive' };
    }
    const revision = await this.#store.getRevision(head.revisionId);
    const trigger = revision?.content.trigger;
    if (trigger === undefined || (trigger.kind !== 'cron' && trigger.kind !== 'once')) {
      return { status: 'rejected', reason: 'noSchedule' };
    }
    if (trigger.kind === 'once' && (await this.#store.isRevisionSpent(head.revisionId))) {
      return { status: 'rejected', reason: 'spent' };
    }
    const result = await this.#bus.emit({
      type: SCHEDULE_FIRED.type,
      source: SCHEDULER_SOURCE,
      traceId: input.traceId ?? randomUUID(),
      payload: {
        scheduleId: head.flowId,
        flowId: head.flowId,
        revisionId: head.revisionId,
        at: new Date().toISOString(),
      },
    });
    if (result.status !== 'recorded') {
      // The log refused its own record: as far as anvil is concerned the fire did not happen.
      return { status: 'rejected', reason: 'recordRefused' };
    }
    return { status: 'fired', flowId: head.flowId, revisionId: head.revisionId };
  }
}
