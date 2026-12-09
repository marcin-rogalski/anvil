import { describe, expect, it } from 'vitest';
import type { Fact } from '../../domain/Fact';
import type {
  EventLogPort,
  EventQuery,
  FactSearchHit,
  NewFact,
} from '../ports/adapters/EventLogPort';
import { ListFactsUsecase } from './ListFactsUsecase';

const factAt = (seq: number): Fact => ({
  id: `fact-${seq}`,
  seq,
  time: '2026-12-06T00:00:00.000Z',
  type: 'system.ping',
  source: 'system',
  traceId: 'trace-1',
  payload: {},
});

class StubEventLog implements EventLogPort {
  readonly queries: EventQuery[] = [];
  readonly #rows: Fact[];

  constructor(rows: Fact[]) {
    this.#rows = rows;
  }

  async append(_fact: NewFact): Promise<Fact> {
    throw new Error('the list path never appends');
  }

  async search(): Promise<FactSearchHit[]> {
    throw new Error('the list path never searches');
  }

  async query(query: EventQuery): Promise<Fact[]> {
    this.queries.push(query);
    return this.#rows.slice(0, query.limit ?? this.#rows.length);
  }
}

describe('ListFactsUsecase', () => {
  it('probes one past the page to answer hasMore', async () => {
    const log = new StubEventLog([factAt(1), factAt(2), factAt(3)]);
    const result = await new ListFactsUsecase({ eventLog: log }).listFacts({ limit: 2 });
    expect(log.queries[0]?.limit).toBe(3);
    expect(result.facts.map((fact) => fact.seq)).toEqual([1, 2]);
    expect(result.hasMore).toBe(true);
  });

  it('reports no more when the store returns a short page', async () => {
    const log = new StubEventLog([factAt(1), factAt(2)]);
    const result = await new ListFactsUsecase({ eventLog: log }).listFacts({ limit: 2 });
    expect(result.facts).toHaveLength(2);
    expect(result.hasMore).toBe(false);
  });

  it('defaults the limit when the caller asks for none', async () => {
    const log = new StubEventLog([]);
    await new ListFactsUsecase({ eventLog: log }).listFacts({});
    expect(log.queries[0]?.limit).toBe(101);
  });

  it('clamps the limit so the probe stays under the store ceiling', async () => {
    const log = new StubEventLog([factAt(1)]);
    const result = await new ListFactsUsecase({ eventLog: log }).listFacts({ limit: 10_000 });
    expect(log.queries[0]?.limit).toBe(501);
    expect(result.facts).toHaveLength(1);
    expect(result.hasMore).toBe(false);
  });

  it('carries every filter through to the store unchanged', async () => {
    const log = new StubEventLog([]);
    await new ListFactsUsecase({ eventLog: log }).listFacts({
      types: ['system.*'],
      sources: ['system'],
      traceId: 'trace-9',
      from: '2026-12-06T00:00:00.000Z',
      to: '2026-12-06T01:00:00.000Z',
      after: 41,
      limit: 10,
    });
    expect(log.queries[0]).toEqual({
      types: ['system.*'],
      sources: ['system'],
      traceId: 'trace-9',
      from: '2026-12-06T00:00:00.000Z',
      to: '2026-12-06T01:00:00.000Z',
      after: 41,
      limit: 11,
    });
  });
});
