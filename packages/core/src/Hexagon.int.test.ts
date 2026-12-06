import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SignalMessage } from './domain/BusMessage';
import { SYSTEM_PING } from './domain/FactType';
import type { Fact } from './domain/Fact';
import { SYSTEM_SOURCE } from './domain/SourceRegistry';
import { composedDriven } from './composedDriven';
import { composedUsecases } from './composedUsecases';
import type { RecordEventInput } from './application/ports/usecases/RecordEventPort';
import type { UnprocessedState } from './domain/UnprocessedProjection';

describe('the event-log hexagon', () => {
  let directory: string;
  let driven: ReturnType<typeof composedDriven>;
  let usecases: ReturnType<typeof composedUsecases>;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-hexagon-'));
    driven = composedDriven(join(directory, 'anvil.db'));
    usecases = composedUsecases(driven);
  });

  afterEach(() => {
    driven.db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const record = async (input: RecordEventInput): Promise<Fact> => {
    const result = await usecases.recordEvent.recordEvent(input);
    if (result.status !== 'recorded') {
      throw new Error(`expected the fact to be recorded, got "${result.reason}"`);
    }
    return result.fact;
  };

  it('records through the gate and queries back on every filter dimension', async () => {
    driven.sourceRegistry.register('ha-bridge');
    const first = await record({
      type: SYSTEM_PING.type,
      source: SYSTEM_SOURCE,
      traceId: 'trace-a',
      payload: { note: 'first' },
      time: '2026-12-06T01:00:00.000Z',
    });
    const second = await record({
      type: SYSTEM_PING.type,
      source: 'ha-bridge',
      traceId: 'trace-b',
      payload: { note: 'second' },
      time: '2026-12-06T02:00:00.000Z',
    });

    expect(await driven.eventLog.query({ types: [SYSTEM_PING.type] })).toHaveLength(2);
    expect(await driven.eventLog.query({ types: ['system.*'] })).toHaveLength(2);
    expect(await driven.eventLog.query({ sources: ['ha-bridge'] })).toHaveLength(1);
    expect(await driven.eventLog.query({ traceId: 'trace-b' })).toHaveLength(1);

    const window = await driven.eventLog.query({
      from: '2026-12-06T01:30:00.000Z',
      to: '2026-12-06T02:30:00.000Z',
    });
    expect(window.map((fact) => fact.id)).toEqual([second.id]);

    const paged = await driven.eventLog.query({ after: first.seq, limit: 10 });
    expect(paged.map((fact) => fact.id)).toEqual([second.id]);
  });

  it('refuses unknown types and sources as queryable rejection facts', async () => {
    const byType = await usecases.recordEvent.recordEvent({
      type: 'chat.unknown',
      source: SYSTEM_SOURCE,
      traceId: 'trace-r',
      payload: {},
    });
    const bySource = await usecases.recordEvent.recordEvent({
      type: SYSTEM_PING.type,
      source: 'stranger',
      traceId: 'trace-r',
      payload: {},
    });
    expect(byType.status).toBe('rejected');
    expect(bySource.status).toBe('rejected');

    const [typeRejection] = await driven.eventLog.query({ types: ['log.typeRejected'] });
    expect(typeRejection?.payload).toMatchObject({
      reason: 'unknownType',
      attemptedType: 'chat.unknown',
    });
    const [sourceRejection] = await driven.eventLog.query({ types: ['log.sourceRejected'] });
    expect(sourceRejection?.payload).toMatchObject({
      reason: 'unknownSource',
      attemptedSource: 'stranger',
    });
  });

  it('advances the unprocessed projection incrementally and survives a rebuild', async () => {
    const pings = [
      await record({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-p',
        payload: { n: 1 },
      }),
      await record({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-p',
        payload: { n: 2 },
      }),
      await record({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-p',
        payload: { n: 3 },
      }),
    ];
    const stateOf = async (): Promise<UnprocessedState> => {
      const checkpoint = await driven.checkpoints.find('unprocessed');
      return usecases.unprocessed.parse(checkpoint?.state ?? usecases.unprocessed.initial);
    };

    let run = await usecases.projectionRunner.advance(usecases.unprocessed);
    expect(run.processed).toBe(3);
    expect((await stateOf()).pending).toHaveLength(3);

    driven.typeRegistry.register({
      type: 'inbox.handled',
      description: 'A consumer reports it handled an addressed fact.',
      defaultPriority: 'normal',
    });
    for (const ping of pings.slice(0, 2)) {
      await record({
        type: 'inbox.handled',
        source: SYSTEM_SOURCE,
        traceId: 'trace-p',
        payload: { handledFactId: ping.id },
      });
    }

    run = await usecases.projectionRunner.advance(usecases.unprocessed);
    expect(run.processed).toBe(2);
    const [lastPing] = pings.slice(2);
    if (!lastPing) throw new Error('expected three pings');
    expect((await stateOf()).pending).toEqual([{ factId: lastPing.id, seq: lastPing.seq }]);

    run = await usecases.projectionRunner.rebuild(usecases.unprocessed);
    expect(run.processed).toBe(5);
    expect((await stateOf()).pending).toEqual([{ factId: lastPing.id, seq: lastPing.seq }]);
  });

  it('pages a 10 000-fact log without gaps and keeps query p95 under 50 ms', async () => {
    const base = Date.parse('2026-12-01T00:00:00.000Z');
    const timeOf = (seq: number): string => new Date(base + seq * 1000).toISOString();
    const insert = driven.db.connection.prepare(
      `INSERT INTO facts (id, time, type, source, trace_id, span_id, parent_span_id, priority, payload)
       VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?);`,
    );
    driven.db.connection.transaction(() => {
      for (let seq = 1; seq <= 10_000; seq += 1) {
        insert.run(
          `seed-${seq}`,
          timeOf(seq),
          seq % 3 === 0 ? 'sensor.temp' : SYSTEM_PING.type,
          seq % 2 === 0 ? 'ha-bridge' : SYSTEM_SOURCE,
          `trace-${String(seq % 100).padStart(2, '0')}`,
          '{}',
        );
      }
    })();

    const seen: number[] = [];
    let cursor = 0;
    for (;;) {
      const page = await driven.eventLog.query({ after: cursor, limit: 1000 });
      if (page.length === 0) break;
      for (const fact of page) seen.push(fact.seq);
      const last = page[page.length - 1];
      if (!last) break;
      cursor = last.seq;
    }
    expect(seen).toHaveLength(10_000);
    expect(new Set(seen).size).toBe(10_000);
    expect(seen[0]).toBe(1);
    expect(seen.at(-1)).toBe(10_000);

    const queries = [
      { types: [SYSTEM_PING.type], limit: 100 },
      { types: ['sensor.*'], limit: 100 },
      { sources: ['ha-bridge'], limit: 100 },
      { traceId: 'trace-42', limit: 100 },
      { from: timeOf(4_000), to: timeOf(6_000), limit: 100 },
      { after: 9_000, limit: 1000 },
    ];
    const samples: number[] = [];
    for (let round = 0; round < 5; round += 1) {
      for (const query of queries) {
        const started = performance.now();
        await driven.eventLog.query(query);
        samples.push(performance.now() - started);
      }
    }
    samples.sort((left, right) => left - right);
    const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
    expect(p95).toBeLessThan(50);
  });

  describe('the event bus', () => {
    it('makes a recorded fact observable to a live subscriber in the same call', async () => {
      const received: Fact[] = [];
      usecases.eventBus.subscribe({ types: [SYSTEM_PING.type] }, (message) => {
        if ('fact' in message) {
          received.push(message.fact);
        }
      });

      await usecases.eventBus.emit({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-live',
        payload: { note: 'live' },
      });

      expect(received).toHaveLength(1);
      expect(await driven.eventLog.query({ traceId: 'trace-live' })).toHaveLength(1);
    });

    it('broadcasts a signal to subscribers without writing a log line', async () => {
      await usecases.eventBus.emit({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-signal',
        payload: {},
      });
      const loggedBefore = (await driven.eventLog.query({})).length;
      const signals: SignalMessage[] = [];
      usecases.eventBus.subscribe({ topic: 'stream:x' }, (message) => {
        if ('topic' in message) {
          signals.push(message);
        }
      });

      usecases.eventBus.broadcast({ topic: 'stream:x', payload: { chunk: 1 } });

      expect(signals).toHaveLength(1);
      expect(signals[0]?.topic).toBe('stream:x');
      expect((await driven.eventLog.query({})).length).toBe(loggedBefore);
    });

    it('records a handler error as a fact under the originating trace', async () => {
      usecases.eventBus.subscribe({}, () => {
        throw new Error('boom');
      });

      await usecases.eventBus.emit({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-error',
        payload: {},
      });

      const [error] = await driven.eventLog.query({ types: ['bus.handlerError'] });
      expect(error?.traceId).toBe('trace-error');
      expect(error?.payload).toMatchObject({ error: 'boom', name: SYSTEM_PING.type });
    });
  });

  describe('the stream registry', () => {
    it('writes two log rows for a 4 000-chunk stream and delivers every chunk as a signal', async () => {
      const handle = await usecases.streamRegistry.openStream({
        traceId: 'trace-stream',
        kind: 'reply',
        openedBy: 'provider.chat',
      });
      const signals: string[] = [];
      usecases.eventBus.subscribe({ topic: `stream:${handle.streamId}` }, (message) => {
        if ('topic' in message && typeof message.payload === 'string') {
          signals.push(message.payload);
        }
      });

      for (let index = 0; index < 4_000; index += 1) {
        handle.push(`chunk-${index}`);
      }
      await handle.close({ kind: 'completed', text: 'chunk-3999' });

      expect(signals).toHaveLength(4_000);
      const rows = await driven.eventLog.query({ types: ['stream.*'] });
      expect(rows.map((fact) => fact.type)).toEqual(['stream.started', 'stream.completed']);
      expect(rows[1]?.payload).toMatchObject({
        streamId: handle.streamId,
        text: 'chunk-3999',
        evicted: 3_744,
      });
    });

    it('reports an open stream as incomplete until it reaches a terminal', async () => {
      const handle = await usecases.streamRegistry.openStream({
        traceId: 'trace-dead',
        kind: 'reply',
        openedBy: 'provider.chat',
      });

      const [incomplete] = await usecases.streamRegistry.incompleteStreams();
      expect(incomplete).toMatchObject({
        streamId: handle.streamId,
        traceId: 'trace-dead',
        kind: 'reply',
        openedBy: 'provider.chat',
      });

      await handle.close({ kind: 'completed', text: 'done' });
      expect(await usecases.streamRegistry.incompleteStreams()).toEqual([]);
    });

    it('replays a mid-stream attacher, delivers live chunks, and ends on cancel', async () => {
      const handle = await usecases.streamRegistry.openStream({
        traceId: 'trace-attach',
        kind: 'reply',
        openedBy: 'provider.chat',
      });
      handle.push('hello');
      handle.push(' ');
      const iterator = usecases.streamRegistry.attach(handle.streamId);
      expect((await iterator.next()).value).toBe('hello');
      expect((await iterator.next()).value).toBe(' ');

      const live = iterator.next();
      handle.push('world');
      expect((await live).value).toBe('world');

      await usecases.streamRegistry.cancelStream(handle.streamId, 'user stopped');
      expect((await iterator.next()).done).toBe(true);

      const [aborted] = await driven.eventLog.query({ types: ['stream.aborted'] });
      expect(aborted?.payload).toMatchObject({
        streamId: handle.streamId,
        partial: 'hello world',
        reason: 'user stopped',
      });
    });
  });
});
