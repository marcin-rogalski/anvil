import type { EventLogPort } from '../ports/adapters/EventLogPort';
import type {
  SearchFactsHit,
  SearchFactsInput,
  SearchFactsPort,
  SearchFactsResult,
} from '../ports/usecases/SearchFactsPort';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export class SearchFactsUsecase implements SearchFactsPort {
  readonly #eventLog: EventLogPort;

  constructor(deps: { eventLog: EventLogPort }) {
    this.#eventLog = deps.eventLog;
  }

  async searchFacts(input: SearchFactsInput): Promise<SearchFactsResult> {
    const limit = Math.min(input.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const hits = await this.#eventLog.search({
      query: input.query,
      types: input.types,
      limit,
    });
    return {
      hits: hits.map(
        (hit): SearchFactsHit => ({ fact: hit.fact, snippet: hit.snippet, rank: hit.rank }),
      ),
    };
  }
}
