import type { EventLogPort } from '../ports/adapters/EventLogPort';
import type {
  ListFactsInput,
  ListFactsPort,
  ListFactsResult,
} from '../ports/usecases/ListFactsPort';

// The probe (limit + 1) must stay under the store's own ceiling (1000 rows), or a full
// page at the ceiling would report hasMore false while more rows exist.
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

export class ListFactsUsecase implements ListFactsPort {
  readonly #eventLog: EventLogPort;

  constructor(deps: { eventLog: EventLogPort }) {
    this.#eventLog = deps.eventLog;
  }

  async listFacts(input: ListFactsInput): Promise<ListFactsResult> {
    const limit = Math.min(input.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const facts = await this.#eventLog.query({
      types: input.types,
      sources: input.sources,
      traceId: input.traceId,
      from: input.from,
      to: input.to,
      after: input.after,
      limit: limit + 1,
    });
    const hasMore = facts.length > limit;
    return { facts: hasMore ? facts.slice(0, limit) : facts, hasMore };
  }
}
