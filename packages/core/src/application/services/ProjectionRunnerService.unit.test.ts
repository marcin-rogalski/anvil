import { describe, expect, it } from 'vitest';
import type { Fact } from '../../domain/Fact';
import type { ProjectionDefinition } from '../../domain/Projection';
import type {
  EventLogPort,
  EventQuery,
  FactSearchHit,
  NewFact,
} from '../ports/adapters/EventLogPort';
import type {
  ProjectionCheckpoint,
  ProjectionCheckpointStorePort,
} from '../ports/adapters/ProjectionCheckpointStorePort';
import { ProjectionRunnerService } from './ProjectionRunnerService';

class FakeEventLog implements EventLogPort {
  readonly facts: Fact[] = [];

  async append(fact: NewFact): Promise<Fact> {
    const stored: Fact = {
      id: `id-${this.facts.length + 1}`,
      seq: this.facts.length + 1,
      time: fact.time,
      type: fact.type,
      source: fact.source,
      traceId: fact.traceId,
      payload: fact.payload,
    };
    this.facts.push(stored);
    return stored;
  }

  async search(): Promise<FactSearchHit[]> {
    return [];
  }

  async query(query: EventQuery): Promise<Fact[]> {
    const after = query.after;
    const rows = after === undefined ? this.facts : this.facts.filter((fact) => fact.seq > after);
    const limit = Math.min(query.limit ?? 100, 1000);
    return rows.slice(0, limit);
  }
}

class FakeCheckpointStore implements ProjectionCheckpointStorePort {
  readonly saved: ProjectionCheckpoint[] = [];
  readonly #checkpoints = new Map<string, ProjectionCheckpoint>();

  async find(name: string): Promise<ProjectionCheckpoint | undefined> {
    return this.#checkpoints.get(name);
  }

  async save(checkpoint: ProjectionCheckpoint): Promise<void> {
    this.#checkpoints.set(checkpoint.name, checkpoint);
    this.saved.push(checkpoint);
  }
}

interface CounterState {
  readonly count: number;
}

const counterProjection: ProjectionDefinition<CounterState> = {
  name: 'counter',
  initial: { count: 0 },
  parse(raw) {
    if (
      typeof raw === 'object' &&
      raw !== null &&
      typeof (raw as CounterState).count === 'number'
    ) {
      return raw as CounterState;
    }
    throw new Error('corrupt counter state');
  },
  fold(state, facts) {
    return { count: state.count + facts.length };
  },
};

const seedFacts = (log: FakeEventLog, count: number): void => {
  for (let index = 0; index < count; index += 1) {
    const seq = log.facts.length + 1;
    void log.facts.push({
      id: `id-${seq}`,
      seq,
      time: '2026-12-06T00:00:00.000Z',
      type: 'system.ping',
      source: 'system',
      traceId: 'trace-1',
      payload: {},
    });
  }
};

const buildService = (): {
  service: ProjectionRunnerService;
  log: FakeEventLog;
  store: FakeCheckpointStore;
} => {
  const log = new FakeEventLog();
  const store = new FakeCheckpointStore();
  return {
    service: new ProjectionRunnerService({ eventLog: log, checkpoints: store }),
    log,
    store,
  };
};

describe('ProjectionRunnerService', () => {
  it('pages over the whole log on the first advance', async () => {
    const { service, log, store } = buildService();
    seedFacts(log, 1500);
    const run = await service.advance(counterProjection);
    expect(run).toEqual({ processed: 1500, lastSeq: 1500 });
    expect(store.saved).toHaveLength(1);
    expect(store.saved[0]).toEqual({ name: 'counter', lastSeq: 1500, state: { count: 1500 } });
  });

  it('advances only the facts appended since the checkpoint', async () => {
    const { service, log } = buildService();
    seedFacts(log, 10);
    await service.advance(counterProjection);
    seedFacts(log, 3);
    const run = await service.advance(counterProjection);
    expect(run).toEqual({ processed: 3, lastSeq: 13 });
  });

  it('saves nothing when there are no new facts', async () => {
    const { service, log, store } = buildService();
    seedFacts(log, 5);
    await service.advance(counterProjection);
    const savesBefore = store.saved.length;
    const run = await service.advance(counterProjection);
    expect(run).toEqual({ processed: 0, lastSeq: 5 });
    expect(store.saved).toHaveLength(savesBefore);
  });

  it('rebuilds from zero even after a checkpoint exists', async () => {
    const { service, log, store } = buildService();
    seedFacts(log, 10);
    await service.advance(counterProjection);
    seedFacts(log, 5);
    const run = await service.rebuild(counterProjection);
    expect(run).toEqual({ processed: 15, lastSeq: 15 });
    expect(store.saved.at(-1)).toEqual({ name: 'counter', lastSeq: 15, state: { count: 15 } });
  });

  it('fails loudly when the stored checkpoint state is corrupt', async () => {
    const { service, store } = buildService();
    await store.save({ name: 'counter', lastSeq: 3, state: { count: 'many' } });
    await expect(service.advance(counterProjection)).rejects.toThrow('corrupt counter state');
  });
});
