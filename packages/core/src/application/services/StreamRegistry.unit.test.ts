import { describe, expect, it } from 'vitest';
import type { BusMessage } from '../../domain/BusMessage';
import type { Fact } from '../../domain/Fact';
import type {
  EventLogPort,
  EventQuery,
  FactSearchHit,
  NewFact,
} from '../ports/adapters/EventLogPort';
import type {
  RecordEventInput,
  RecordEventPort,
  RecordEventResult,
} from '../ports/usecases/RecordEventPort';
import { EventBus } from './EventBus';
import { StreamRegistry } from './StreamRegistry';

class FakeRecordEvent implements RecordEventPort {
  readonly calls: RecordEventInput[] = [];
  #seq = 0;

  async recordEvent(input: RecordEventInput): Promise<RecordEventResult> {
    this.calls.push(input);
    this.#seq += 1;
    return {
      status: 'recorded',
      fact: {
        id: `fact-${this.#seq}`,
        seq: this.#seq,
        time: '2026-12-06T00:00:00.000Z',
        type: input.type,
        source: input.source,
        traceId: input.traceId,
        payload: input.payload,
      },
    };
  }
}

class RejectingRecordEvent implements RecordEventPort {
  refusedStreamId: string | undefined;

  async recordEvent(input: RecordEventInput): Promise<RecordEventResult> {
    const payload = input.payload;
    if (typeof payload === 'object' && payload !== null && 'streamId' in payload) {
      this.refusedStreamId = String(payload.streamId);
    }
    return {
      status: 'rejected',
      reason: 'invalidPayload',
      rejection: {
        id: 'rejection-1',
        seq: 1,
        time: '2026-12-06T00:00:00.000Z',
        type: 'log.payloadRejected',
        source: 'log',
        traceId: input.traceId,
        payload: {},
      },
    };
  }
}

class FakeEventLog implements EventLogPort {
  readonly facts: Fact[] = [];
  #seq = 0;

  async append(fact: NewFact): Promise<Fact> {
    this.#seq += 1;
    const stored: Fact = {
      id: `fact-${this.#seq}`,
      seq: this.#seq,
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
    const types = query.types === undefined ? undefined : new Set(query.types);
    return this.facts
      .filter((fact) => types === undefined || types.has(fact.type))
      .filter((fact) => query.after === undefined || fact.seq > query.after)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, query.limit ?? this.facts.length);
  }
}

function callOf(calls: RecordEventInput[], type: string): RecordEventInput | undefined {
  return calls.find((call) => call.type === type);
}

function streamFact(seq: number, type: string, payload: Record<string, unknown>): Fact {
  return {
    id: `fact-${seq}`,
    seq,
    time: '2026-12-06T00:00:00.000Z',
    type,
    source: 'stream',
    traceId: 'trace-1',
    payload,
  };
}

function meta(traceId = 'trace-1') {
  return { traceId, kind: 'reply', openedBy: 'provider.chat' };
}

function setup(bufferCap?: number) {
  const recordEvent = new FakeRecordEvent();
  const eventLog = new FakeEventLog();
  const bus = new EventBus(recordEvent);
  const registry = new StreamRegistry(bus, eventLog, bufferCap);
  return { recordEvent, eventLog, bus, registry };
}

function collectSignals(bus: EventBus, streamId: string): unknown[] {
  const signals: unknown[] = [];
  bus.subscribe({ topic: `stream:${streamId}` }, (message: BusMessage) => {
    if ('topic' in message) {
      signals.push(message.payload);
    }
  });
  return signals;
}

describe('StreamRegistry', () => {
  describe('openStream', () => {
    it('records stream.started carrying the meta and the stream id', async () => {
      const { registry, recordEvent } = setup();
      const handle = await registry.openStream(meta());

      const started = callOf(recordEvent.calls, 'stream.started');
      expect(started?.traceId).toBe('trace-1');
      expect(started?.payload).toMatchObject({
        streamId: handle.streamId,
        kind: 'reply',
        openedBy: 'provider.chat',
      });
      expect(started?.payload).toHaveProperty('openedAt');
    });

    it('leaves no stream behind when the log refuses the start', async () => {
      const recordEvent = new RejectingRecordEvent();
      const bus = new EventBus(recordEvent);
      const registry = new StreamRegistry(bus, new FakeEventLog());

      await expect(registry.openStream(meta())).rejects.toThrow(/refused/);

      if (!recordEvent.refusedStreamId) {
        throw new Error('expected the refused start to carry a stream id');
      }
      expect(registry.abortSignalFor(recordEvent.refusedStreamId)).toBeUndefined();
    });
  });

  describe('push', () => {
    it('broadcasts each chunk as a signal on the stream topic', async () => {
      const { registry, bus } = setup();
      const handle = await registry.openStream(meta());
      const signals = collectSignals(bus, handle.streamId);

      handle.push('hello');
      handle.push(' world');

      expect(signals).toEqual(['hello', ' world']);
    });

    it('ignores a chunk pushed after the stream is terminal', async () => {
      const { registry, bus } = setup();
      const handle = await registry.openStream(meta());
      await handle.close({ kind: 'completed', text: 'done' });
      const signals = collectSignals(bus, handle.streamId);

      handle.push('late');

      expect(signals).toHaveLength(0);
    });
  });

  describe('buffer', () => {
    it('evicts the oldest chunk past the cap and counts it in the terminal fact', async () => {
      const { registry, recordEvent } = setup(2);
      const handle = await registry.openStream(meta());

      handle.push('a');
      handle.push('b');
      handle.push('c');
      await handle.close({ kind: 'completed', text: 'abc' });

      expect(callOf(recordEvent.calls, 'stream.completed')?.payload).toMatchObject({
        text: 'abc',
        evicted: 1,
      });
    });
  });

  describe('terminal', () => {
    it('records the terminal fact with the outcome and the meta', async () => {
      const { registry, recordEvent } = setup();
      const handle = await registry.openStream(meta());

      await handle.close({ kind: 'failed', error: 'boom', reason: 'provider down' });

      const failed = callOf(recordEvent.calls, 'stream.failed');
      expect(failed?.payload).toMatchObject({
        error: 'boom',
        reason: 'provider down',
        kind: 'reply',
        openedBy: 'provider.chat',
        evicted: 0,
      });
      expect(callOf(recordEvent.calls, 'stream.completed')).toBeUndefined();
      expect(callOf(recordEvent.calls, 'stream.aborted')).toBeUndefined();
    });

    it('refuses a second terminal with stream.doubleTerminal', async () => {
      const { registry, recordEvent } = setup();
      const handle = await registry.openStream(meta());

      await handle.close({ kind: 'completed', text: 'done' });
      await handle.close({ kind: 'failed', error: 'x', reason: 'y' });

      expect(callOf(recordEvent.calls, 'stream.doubleTerminal')?.payload).toMatchObject({
        attempted: 'failed',
        alreadyTerminal: 'completed',
      });
      expect(recordEvent.calls.filter((call) => call.type === 'stream.completed')).toHaveLength(1);
      expect(callOf(recordEvent.calls, 'stream.failed')).toBeUndefined();
    });
  });

  describe('cancelStream', () => {
    it('aborts the producer signal and records aborted with the arrived partial', async () => {
      const { registry, recordEvent } = setup();
      const handle = await registry.openStream(meta());
      handle.push('partial ');
      handle.push('text');
      const signal = registry.abortSignalFor(handle.streamId);

      await registry.cancelStream(handle.streamId, 'user stopped');

      expect(signal?.aborted).toBe(true);
      expect(callOf(recordEvent.calls, 'stream.aborted')?.payload).toMatchObject({
        partial: 'partial text',
        reason: 'user stopped',
      });
    });

    it('reports the whole arrived text as partial past the buffer cap', async () => {
      const { registry, recordEvent } = setup(2);
      const handle = await registry.openStream(meta());
      handle.push('a');
      handle.push('b');
      handle.push('c');
      handle.push('d');

      await registry.cancelStream(handle.streamId, 'user stopped');

      expect(callOf(recordEvent.calls, 'stream.aborted')?.payload).toMatchObject({
        partial: 'abcd',
        evicted: 2,
      });
    });

    it('throws for a stream that was never opened', () => {
      const { registry } = setup();
      expect(() => registry.cancelStream('missing', 'x')).toThrow(/not open/);
    });

    it('exposes no signal for an unknown stream', () => {
      const { registry } = setup();
      expect(registry.abortSignalFor('missing')).toBeUndefined();
    });
  });

  describe('incompleteStreams', () => {
    it('returns a started stream that has no terminal fact', async () => {
      const { eventLog, registry } = setup();
      eventLog.facts.push(
        streamFact(1, 'stream.started', {
          streamId: 's1',
          kind: 'reply',
          openedBy: 'provider.chat',
          openedAt: '2026-12-06T00:00:00.000Z',
        }),
        streamFact(2, 'stream.started', {
          streamId: 's2',
          kind: 'reply',
          openedBy: 'provider.chat',
          openedAt: '2026-12-06T00:00:01.000Z',
        }),
        streamFact(3, 'stream.completed', { streamId: 's2' }),
      );

      expect(await registry.incompleteStreams()).toEqual([
        {
          streamId: 's1',
          traceId: 'trace-1',
          kind: 'reply',
          openedBy: 'provider.chat',
          openedAt: '2026-12-06T00:00:00.000Z',
        },
      ]);
    });

    it('returns nothing when every stream reached a terminal', async () => {
      const { eventLog, registry } = setup();
      eventLog.facts.push(
        streamFact(1, 'stream.started', {
          streamId: 's1',
          kind: 'reply',
          openedBy: 'provider.chat',
          openedAt: '2026-12-06T00:00:00.000Z',
        }),
        streamFact(2, 'stream.aborted', { streamId: 's1' }),
      );

      expect(await registry.incompleteStreams()).toEqual([]);
    });

    it('returns nothing for an empty log', async () => {
      const { registry } = setup();
      expect(await registry.incompleteStreams()).toEqual([]);
    });

    it('pages past the first query window', async () => {
      const { eventLog, registry } = setup();
      for (let seq = 1; seq <= 600; seq += 1) {
        eventLog.facts.push(
          streamFact(seq, 'stream.started', {
            streamId: `s${seq}`,
            kind: 'reply',
            openedBy: 'provider.chat',
            openedAt: '2026-12-06T00:00:00.000Z',
          }),
        );
        if (seq < 600) {
          eventLog.facts.push(streamFact(seq + 1000, 'stream.completed', { streamId: `s${seq}` }));
        }
      }

      expect(await registry.incompleteStreams()).toEqual([
        {
          streamId: 's600',
          traceId: 'trace-1',
          kind: 'reply',
          openedBy: 'provider.chat',
          openedAt: '2026-12-06T00:00:00.000Z',
        },
      ]);
    });

    it('skips stream facts whose payload carries no stream id', async () => {
      const { eventLog, registry } = setup();
      eventLog.facts.push(streamFact(1, 'stream.started', { kind: 'reply' }));

      expect(await registry.incompleteStreams()).toEqual([]);
    });
  });

  describe('attach', () => {
    it('replays the buffer, delivers a live chunk, and ends on the terminal', async () => {
      const { registry } = setup();
      const handle = await registry.openStream(meta());
      handle.push('a');
      handle.push('b');
      const iterator = registry.attach(handle.streamId);

      expect((await iterator.next()).value).toBe('a');
      expect((await iterator.next()).value).toBe('b');
      handle.push('c');
      expect((await iterator.next()).value).toBe('c');
      await handle.close({ kind: 'completed', text: 'abc' });
      expect((await iterator.next()).done).toBe(true);
    });

    it('wakes a parked iterator when a chunk arrives', async () => {
      const { registry } = setup();
      const handle = await registry.openStream(meta());
      const iterator = registry.attach(handle.streamId);
      const parked = iterator.next();

      handle.push('live');

      expect((await parked).value).toBe('live');
    });

    it('replays the buffer and ends for a stream that is already terminal', async () => {
      const { registry } = setup();
      const handle = await registry.openStream(meta());
      handle.push('a');
      await handle.close({ kind: 'completed', text: 'a' });

      const iterator = registry.attach(handle.streamId);

      expect((await iterator.next()).value).toBe('a');
      expect((await iterator.next()).done).toBe(true);
    });

    it('replays only chunks from the cursor', async () => {
      const { registry } = setup();
      const handle = await registry.openStream(meta());
      handle.push('a');
      handle.push('b');
      handle.push('c');

      const iterator = registry.attach(handle.streamId, { fromSeq: 2 });

      expect((await iterator.next()).value).toBe('b');
      expect((await iterator.next()).value).toBe('c');
      await handle.close({ kind: 'completed', text: 'abc' });
      expect((await iterator.next()).done).toBe(true);
    });

    it('delivers to two concurrent attachers and ends both on the terminal', async () => {
      const { registry } = setup();
      const handle = await registry.openStream(meta());
      const first = registry.attach(handle.streamId);
      const second = registry.attach(handle.streamId);
      const firstPending = first.next();
      const secondPending = second.next();

      handle.push('x');

      expect((await firstPending).value).toBe('x');
      expect((await secondPending).value).toBe('x');
      await handle.close({ kind: 'completed', text: 'x' });
      expect((await first.next()).done).toBe(true);
      expect((await second.next()).done).toBe(true);
    });

    it('throws when attaching to a stream that was never opened', async () => {
      const { registry } = setup();
      const iterator = registry.attach('missing');
      await expect(iterator.next()).rejects.toThrow(/not open/);
    });
  });

  describe('performance', () => {
    it('pushes 10 000 chunks with bounded memory, no signal loss and stable delivery', async () => {
      const { registry, bus, recordEvent } = setup();
      const handle = await registry.openStream(meta());
      const signals = collectSignals(bus, handle.streamId);
      const iterator = registry.attach(handle.streamId);
      const chunks = 10_000;
      const latencies: number[] = [];

      for (let index = 0; index < chunks; index += 1) {
        const pushedAt = performance.now();
        handle.push(`chunk-${index}`);
        const next = await iterator.next();
        expect(next.value).toBe(`chunk-${index}`);
        latencies.push(performance.now() - pushedAt);
      }
      latencies.sort((left, right) => left - right);
      const p95 = latencies[Math.ceil(latencies.length * 0.95) - 1];
      expect(p95).toBeLessThan(50);

      expect(signals).toHaveLength(chunks);

      await handle.close({ kind: 'completed', text: `chunk-${chunks - 1}` });
      const late = registry.attach(handle.streamId);
      let replayed = 0;
      for (;;) {
        const next = await late.next();
        if (next.done) {
          break;
        }
        replayed += 1;
      }
      expect(replayed).toBe(StreamRegistry.defaultBufferCap);
      expect(callOf(recordEvent.calls, 'stream.completed')?.payload).toMatchObject({
        evicted: chunks - StreamRegistry.defaultBufferCap,
      });
    });
  });
});
