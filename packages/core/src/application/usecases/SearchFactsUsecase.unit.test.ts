import { describe, expect, it } from 'vitest';
import type { Fact } from '../../domain/Fact';
import type {
  EventLogPort,
  FactSearchHit,
  FactSearchQuery,
  NewFact,
} from '../ports/adapters/EventLogPort';
import { SearchFactsUsecase } from './SearchFactsUsecase';

class StubEventLog implements EventLogPort {
  readonly searches: FactSearchQuery[] = [];

  constructor(readonly hits: FactSearchHit[] = []) {}

  async append(_fact: NewFact): Promise<Fact> {
    throw new Error('the search path never appends');
  }

  async query(): Promise<Fact[]> {
    throw new Error('the search path never lists');
  }

  async search(query: FactSearchQuery): Promise<FactSearchHit[]> {
    this.searches.push(query);
    return this.hits;
  }
}

const fact: Fact = {
  id: 'fact-1',
  seq: 1,
  time: '2026-12-10T00:00:00.000Z',
  type: 'session.prompt.submitted',
  source: 'system',
  traceId: 'trace-1',
  payload: { text: 'hello zebrafloss' },
};

describe('SearchFactsUsecase', () => {
  it('passes the words and the type filter to the log', async () => {
    const stub = new StubEventLog();
    const usecase = new SearchFactsUsecase({ eventLog: stub });
    await usecase.searchFacts({ query: 'hello zebrafloss', types: ['session.prompt.submitted'] });
    expect(stub.searches).toEqual([
      { query: 'hello zebrafloss', types: ['session.prompt.submitted'], limit: 20 },
    ]);
  });

  it('clamps an oversized page size to the ceiling', async () => {
    const stub = new StubEventLog();
    const usecase = new SearchFactsUsecase({ eventLog: stub });
    await usecase.searchFacts({ query: 'hello', limit: 5000 });
    expect(stub.searches[0]?.limit).toBe(100);
  });

  it('answers the hits the log found, field by field', async () => {
    const hit: FactSearchHit = { fact, snippet: 'hello <mark>zebrafloss</mark>', rank: -1.5 };
    const stub = new StubEventLog([hit]);
    const usecase = new SearchFactsUsecase({ eventLog: stub });
    const result = await usecase.searchFacts({ query: 'zebrafloss' });
    expect(result.hits).toEqual([hit]);
  });
});
