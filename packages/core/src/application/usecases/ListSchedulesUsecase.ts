import type { ScheduleSummary, ListSchedulesPort } from '../ports/usecases/ListSchedulesPort';
import type { FlowStorePort } from '../ports/adapters/FlowStorePort';

export class ListSchedulesUsecase implements ListSchedulesPort {
  readonly #store: FlowStorePort;

  constructor(deps: { store: FlowStorePort }) {
    this.#store = deps.store;
  }

  // The scheduler holds no authoritative state, so the active registrations are derived
  // from the flow store: active heads with a cron or once trigger, the once ones
  // annotated with whether their revision already spent it.
  async listSchedules(): Promise<ScheduleSummary[]> {
    const summaries: ScheduleSummary[] = [];
    for (const head of await this.#store.listHeads({ status: 'active' })) {
      const revision = await this.#store.getRevision(head.revisionId);
      const trigger = revision?.content.trigger;
      if (trigger === undefined || (trigger.kind !== 'cron' && trigger.kind !== 'once')) {
        continue;
      }
      summaries.push({
        flowId: head.flowId,
        revisionId: head.revisionId,
        kind: trigger.kind,
        expression: trigger.kind === 'cron' ? trigger.cron : trigger.once,
        tz: trigger.tz,
        spent: trigger.kind === 'once' ? await this.#store.isRevisionSpent(head.revisionId) : false,
      });
    }
    return summaries;
  }
}
