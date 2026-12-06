import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineCapability } from '@anvil/sdk';
import { z } from 'zod';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SignalMessage } from './domain/BusMessage';
import { SYSTEM_PING } from './domain/FactType';
import type { Fact } from './domain/Fact';
import { SYSTEM_SOURCE } from './domain/SourceRegistry';
import { Blackboard } from './application/services/Blackboard';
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

  it('records every flow-run fact type under one trace', async () => {
    const types = [
      'flow.run.started',
      'flow.run.completed',
      'flow.run.failed',
      'flow.run.cancelled',
      'node.started',
      'node.finished',
      'node.failed',
    ];
    for (const type of types) {
      await record({ type, source: 'flow', traceId: 'trace-run', payload: {} });
    }
    expect(await driven.eventLog.query({ traceId: 'trace-run' })).toHaveLength(7);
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

  describe('the capability gate', () => {
    it('invokes a registered capability and records the fact under the caller trace', async () => {
      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'system.echo',
        input: { text: 'hi' },
        traceId: 'trace-echo',
        grantedPermissions: [],
      });

      expect(result).toEqual({ status: 'invoked', output: { echoed: 'hi' } });
      const [invoked] = await driven.eventLog.query({ types: ['capability.invoked'] });
      expect(invoked?.traceId).toBe('trace-echo');
      expect(invoked?.source).toBe('capability');
      expect(invoked?.payload).toMatchObject({ capabilityId: 'system.echo' });
    });

    it('invokes the time reference capability with a schema-validated string output', async () => {
      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'system.now',
        input: {},
        traceId: 'trace-now',
        grantedPermissions: [],
      });

      expect(result.status).toBe('invoked');
      expect(result.status === 'invoked' && result.output).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
      );
    });

    it('rejects invalid input as a fact, not past the gate', async () => {
      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'system.echo',
        input: { text: 42 },
        traceId: 'trace-bad',
        grantedPermissions: [],
      });

      expect(result).toEqual({ status: 'rejected', reason: 'invalidInput' });
      const [rejected] = await driven.eventLog.query({ types: ['capability.rejected'] });
      expect(rejected?.payload).toMatchObject({
        capabilityId: 'system.echo',
        reason: 'invalidInput',
      });
      expect(await driven.eventLog.query({ types: ['capability.invoked'] })).toHaveLength(0);
    });

    it('rejects an unknown capability as a fact', async () => {
      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'system.missing',
        input: {},
        traceId: 'trace-missing',
        grantedPermissions: [],
      });

      expect(result).toEqual({ status: 'rejected', reason: 'unknownCapability' });
      const [rejected] = await driven.eventLog.query({ types: ['capability.rejected'] });
      expect(rejected?.payload).toMatchObject({
        capabilityId: 'system.missing',
        reason: 'unknownCapability',
      });
    });

    it('checks declared permissions against the granted ones', async () => {
      const guarded = defineCapability({
        id: 'test.guarded',
        description: 'Declares net.local.',
        input: z.object({}),
        output: z.object({ ok: z.boolean() }),
        permissions: ['net.local'],
        run: () => ({ ok: true }),
      });
      driven.capabilityRegistry.register(guarded);

      const refused = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.guarded',
        input: {},
        traceId: 'trace-guard',
        grantedPermissions: [],
      });
      expect(refused).toEqual({ status: 'rejected', reason: 'missingPermission' });
      const [rejected] = await driven.eventLog.query({ types: ['capability.rejected'] });
      expect(rejected?.payload).toMatchObject({
        capabilityId: 'test.guarded',
        reason: 'missingPermission',
        permission: 'net.local',
      });

      const allowed = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.guarded',
        input: {},
        traceId: 'trace-guard',
        grantedPermissions: ['net.local'],
      });
      expect(allowed).toEqual({ status: 'invoked', output: { ok: true } });
    });

    it('fails a capability whose run throws, recording the fact', async () => {
      const throwing = defineCapability({
        id: 'test.throwing',
        description: 'Throws on every call.',
        input: z.object({}),
        output: z.object({ ok: z.boolean() }),
        run: () => {
          throw new Error('boom');
        },
      });
      driven.capabilityRegistry.register(throwing);

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.throwing',
        input: {},
        traceId: 'trace-throw',
        grantedPermissions: [],
      });

      expect(result).toEqual({ status: 'failed', error: 'boom' });
      const [failed] = await driven.eventLog.query({ types: ['capability.failed'] });
      expect(failed?.payload).toMatchObject({
        capabilityId: 'test.throwing',
        error: 'boom',
        stage: 'run',
      });
    });

    it('fails a capability whose output breaks its schema', async () => {
      const lying = defineCapability({
        id: 'test.lying',
        description: 'Returns the wrong shape.',
        input: z.object({}),
        output: z.object({ ok: z.boolean() }),
        // The lie is the point: the schema catches at runtime what TypeScript cannot.
        run: (() => ({ ok: 'yes' })) as unknown as () => { ok: boolean },
      });
      driven.capabilityRegistry.register(lying);

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.lying',
        input: {},
        traceId: 'trace-lie',
        grantedPermissions: [],
      });

      expect(result.status).toBe('failed');
      const [failed] = await driven.eventLog.query({ types: ['capability.failed'] });
      expect(failed?.payload).toMatchObject({ capabilityId: 'test.lying', stage: 'output' });
    });

    it('shares one blackboard factory call across consumers in a run', async () => {
      const counting = defineCapability({
        id: 'test.counting',
        description: 'Provides a key and uses it twice.',
        input: z.object({}),
        output: z.object({ calls: z.number(), value: z.string() }),
        run: async (_input, ctx) => {
          let calls = 0;
          ctx.provide('session', () => {
            calls += 1;
            return 's';
          });
          const first = await ctx.use('session');
          const second = await ctx.use('session');
          return { calls, value: `${String(first)}${String(second)}` };
        },
      });
      driven.capabilityRegistry.register(counting);

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.counting',
        input: {},
        traceId: 'trace-count',
        grantedPermissions: [],
      });

      expect(result).toEqual({ status: 'invoked', output: { calls: 1, value: 'ss' } });
    });

    it('wires the bus and the stream registry into the call context', async () => {
      const streaming = defineCapability({
        id: 'test.streaming',
        description: 'Emits a fact and streams chunks through the context.',
        input: z.object({}),
        output: z.object({ received: z.number() }),
        run: async (_input, ctx) => {
          const emitted = await ctx.emit({ type: 'system.ping', payload: { via: 'ctx' } });
          if (emitted.status !== 'recorded') {
            throw new Error(`emit was refused: ${emitted.reason}`);
          }
          const stream = await ctx.openStream({ kind: 'reply' });
          stream.push('a');
          stream.push('b');
          await stream.close({ kind: 'completed', text: 'ab' });
          let received = 0;
          for await (const chunk of ctx.attach(stream.streamId)) {
            received += chunk.length;
          }
          return { received };
        },
      });
      driven.capabilityRegistry.register(streaming);

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.streaming',
        input: {},
        traceId: 'trace-stream-ctx',
        grantedPermissions: [],
      });

      expect(result).toEqual({ status: 'invoked', output: { received: 2 } });
      const [ping] = await driven.eventLog.query({ types: ['system.ping'] });
      expect(ping?.source).toBe('capability');
      expect(ping?.traceId).toBe('trace-stream-ctx');
      const streamRows = await driven.eventLog.query({
        types: ['stream.started', 'stream.completed'],
      });
      expect(streamRows).toHaveLength(2);
      expect(streamRows[1]?.payload).toMatchObject({ openedBy: 'test.streaming' });
    });

    it('shares one blackboard across invocations when the caller injects it', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.writeBlackboard',
          description: 'Writes a key onto the call context blackboard.',
          input: z.object({}),
          output: z.object({ ok: z.literal(true) }),
          run: (_input, ctx): { ok: true } => {
            ctx.set('written', 'by-run');
            return { ok: true };
          },
        }),
      );
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.readBlackboard',
          description: 'Reads a key off the call context blackboard.',
          input: z.object({ key: z.string() }),
          output: z.object({ value: z.string() }),
          run: (input, ctx) => {
            const value = ctx.get(input.key);
            return { value: typeof value === 'string' ? value : 'absent' };
          },
        }),
      );
      const blackboard = new Blackboard();
      const write = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.writeBlackboard',
        input: {},
        traceId: 'trace-board',
        grantedPermissions: [],
        blackboard,
      });
      expect(write.status).toBe('invoked');
      const read = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.readBlackboard',
        input: { key: 'written' },
        traceId: 'trace-board',
        grantedPermissions: [],
        blackboard,
      });
      expect(read).toEqual({ status: 'invoked', output: { value: 'by-run' } });

      const isolated = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.readBlackboard',
        input: { key: 'written' },
        traceId: 'trace-board',
        grantedPermissions: [],
      });
      expect(isolated).toEqual({ status: 'invoked', output: { value: 'absent' } });
    });

    it('exposes the injected abort signal and a never-firing default', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.signalState',
          description: 'Reports whether its abort signal has fired.',
          input: z.object({}),
          output: z.object({ aborted: z.boolean() }),
          run: (_input, ctx) => ({ aborted: ctx.signal.aborted }),
        }),
      );
      const invokeSignal = (signal: AbortSignal | undefined) =>
        usecases.invokeCapability.invokeCapability({
          capabilityId: 'test.signalState',
          input: {},
          traceId: 'trace-signal',
          grantedPermissions: [],
          signal,
        });
      expect(await invokeSignal(undefined)).toEqual({
        status: 'invoked',
        output: { aborted: false },
      });
      const controller = new AbortController();
      expect(await invokeSignal(controller.signal)).toEqual({
        status: 'invoked',
        output: { aborted: false },
      });
      controller.abort();
      expect(await invokeSignal(controller.signal)).toEqual({
        status: 'invoked',
        output: { aborted: true },
      });
    });
  });

  describe('the flow store', () => {
    const flowDoc = (overrides: Record<string, unknown> = {}) => ({
      id: 'test.saved',
      name: 'Saved flow',
      trigger: { kind: 'manual' },
      nodes: [
        { id: 'echo', capability: 'system.echo' },
        { id: 'chat', binding: '$input.modelRef' },
      ],
      edges: [{ from: { node: 'echo' }, to: { node: 'chat', input: 'modelRef' } }],
      ...overrides,
    });

    const save = (flow: unknown, author: 'agent' | 'human' = 'human') =>
      usecases.saveFlow.saveFlow({ flow, author, traceId: 'trace-flow' });

    it('saves a human flow as an active head and records flow.saved', async () => {
      const result = await save(flowDoc());
      if (result.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${result.reason}"`);
      }
      expect(result.head).toEqual({
        flowId: 'test.saved',
        revisionId: result.revision.revisionId,
        status: 'active',
      });
      const head = await driven.flowStore.findHead('test.saved');
      expect(head?.revisionId).toBe(result.revision.revisionId);
      const [saved] = await driven.eventLog.query({ types: ['flow.saved'] });
      expect(saved?.source).toBe('flow');
      expect(saved?.payload).toEqual({
        flowId: 'test.saved',
        revisionId: result.revision.revisionId,
      });
    });

    it('lands an agent save as proposed and treats an identical re-save as a no-op', async () => {
      const first = await save(flowDoc(), 'agent');
      if (first.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${first.reason}"`);
      }
      expect(first.revision.status).toBe('proposed');
      expect(first.revision.author).toBe('agent');
      expect(first.head.status).toBe('proposed');

      const again = await save(flowDoc(), 'agent');
      expect(again.status).toBe('noop');
      expect(await driven.flowStore.listRevisions('test.saved')).toHaveLength(1);
      expect(await driven.eventLog.query({ types: ['flow.saved'] })).toHaveLength(1);
    });

    it('rejects a flow referencing an unknown capability with a fact', async () => {
      const result = await save(flowDoc({ nodes: [{ id: 'ghost', capability: 'nope.missing' }] }));
      if (result.status !== 'rejected') {
        throw new Error('expected the save to be rejected');
      }
      expect(result.reason).toContain('nope.missing');
      expect(await driven.flowStore.findHead('test.saved')).toBeUndefined();
      const [rejected] = await driven.eventLog.query({ types: ['flow.rejected'] });
      expect(rejected?.payload).toMatchObject({ flowId: 'test.saved' });
    });

    it('rejects a binding that is not a path', async () => {
      const result = await save(
        flowDoc({ nodes: [{ id: 'chat', binding: 'input.modelRef' }], edges: [] }),
      );
      if (result.status !== 'rejected') {
        throw new Error('expected the save to be rejected');
      }
      expect(result.reason).toContain('malformed binding');
    });

    it('rejects an edge endpoint that is not a declared node', async () => {
      const result = await save(
        flowDoc({ edges: [{ from: { node: 'ghost' }, to: { node: 'chat', input: 'x' } }] }),
      );
      if (result.status !== 'rejected') {
        throw new Error('expected the save to be rejected');
      }
      expect(result.reason).toContain('undeclared node "ghost"');
    });

    it('rejects a cron expression that does not parse and accepts one that does', async () => {
      const bad = await save(flowDoc({ trigger: { kind: 'cron', cron: 'every five minutes' } }));
      if (bad.status !== 'rejected') {
        throw new Error('expected the save to be rejected');
      }
      expect(bad.reason).toContain('invalid cron');

      const good = await save(
        flowDoc({ id: 'test.cron', trigger: { kind: 'cron', cron: '*/5 * * * *' } }),
      );
      if (good.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${good.reason}"`);
      }
      expect(good.head.status).toBe('active');
    });

    it('rejects a document that fails the flow schema', async () => {
      const result = await save({
        id: 'not-namespaced',
        name: '',
        trigger: { kind: 'smoke' },
        nodes: [],
        edges: [],
      });
      if (result.status !== 'rejected') {
        throw new Error('expected the save to be rejected');
      }
      expect(result.reason).toContain('failed its schema');
      const [rejected] = await driven.eventLog.query({ types: ['flow.rejected'] });
      expect(rejected?.payload).toMatchObject({ flowId: 'not-namespaced' });
    });

    it('activates a proposed revision into the active head', async () => {
      const saved = await save(flowDoc(), 'agent');
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.activateRevision.activateRevision({
        revisionId: saved.revision.revisionId,
        traceId: 'trace-flow',
      });
      if (result.status !== 'activated') {
        throw new Error(`expected activation, got "${result.reason}"`);
      }
      expect(result.head.status).toBe('active');
      const head = await driven.flowStore.findHead('test.saved');
      expect(head?.status).toBe('active');
      const [activated] = await driven.eventLog.query({ types: ['flow.activated'] });
      expect(activated?.payload).toEqual({
        flowId: 'test.saved',
        revisionId: saved.revision.revisionId,
      });
    });

    it('rejects activating a revision that does not exist', async () => {
      const result = await usecases.activateRevision.activateRevision({
        revisionId: 'a'.repeat(64),
        traceId: 'trace-flow',
      });
      if (result.status !== 'rejected') {
        throw new Error('expected activation to be rejected');
      }
      expect(result.reason).toBe('unknownRevision');
      const [rejected] = await driven.eventLog.query({ types: ['flow.rejected'] });
      expect(rejected?.payload).toMatchObject({
        flowId: '',
        revisionId: 'a'.repeat(64),
        reason: 'unknownRevision',
      });
    });

    it('reverts the head to an older revision without touching history', async () => {
      const first = await save(flowDoc({ name: 'First shape' }));
      if (first.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${first.reason}"`);
      }
      const second = await save(flowDoc({ name: 'Second shape' }));
      if (second.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${second.reason}"`);
      }
      const result = await usecases.revertToRevision.revertToRevision({
        revisionId: first.revision.revisionId,
        traceId: 'trace-flow',
      });
      if (result.status !== 'reverted') {
        throw new Error(`expected the revert to succeed, got "${result.reason}"`);
      }
      expect(result.head.revisionId).toBe(first.revision.revisionId);
      expect(result.head.status).toBe('active');
      expect(await driven.flowStore.listRevisions('test.saved')).toHaveLength(2);
      const [reverted] = await driven.eventLog.query({ types: ['flow.reverted'] });
      expect(reverted?.payload).toEqual({
        flowId: 'test.saved',
        revisionId: first.revision.revisionId,
      });
    });

    it('parks the head at proposed when reverting to a proposed revision', async () => {
      const first = await save(flowDoc({ name: 'First shape' }), 'agent');
      if (first.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${first.reason}"`);
      }
      const second = await save(flowDoc({ name: 'Second shape' }));
      if (second.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${second.reason}"`);
      }
      const result = await usecases.revertToRevision.revertToRevision({
        revisionId: first.revision.revisionId,
        traceId: 'trace-flow',
      });
      if (result.status !== 'reverted') {
        throw new Error(`expected the revert to succeed, got "${result.reason}"`);
      }
      expect(result.head.status).toBe('proposed');
    });

    it('deactivates the head and records the revision it pointed at', async () => {
      const saved = await save(flowDoc());
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.deactivateFlow.deactivateFlow({
        flowId: 'test.saved',
        traceId: 'trace-flow',
      });
      if (result.status !== 'deactivated') {
        throw new Error(`expected deactivation, got "${result.reason}"`);
      }
      expect(result.head.status).toBe('inactive');
      const head = await driven.flowStore.findHead('test.saved');
      expect(head?.status).toBe('inactive');
      const [deactivated] = await driven.eventLog.query({ types: ['flow.deactivated'] });
      expect(deactivated?.payload).toEqual({
        flowId: 'test.saved',
        revisionId: saved.revision.revisionId,
      });
    });

    it('rejects deactivating a flow with no head', async () => {
      const result = await usecases.deactivateFlow.deactivateFlow({
        flowId: 'test.ghost',
        traceId: 'trace-flow',
      });
      if (result.status !== 'rejected') {
        throw new Error('expected deactivation to be rejected');
      }
      expect(result.reason).toBe('unknownFlow');
      const [rejected] = await driven.eventLog.query({ types: ['flow.rejected'] });
      expect(rejected?.payload).toMatchObject({ flowId: 'test.ghost', reason: 'unknownFlow' });
    });

    it('keeps a proposed head out of the active list trigger matching reads', async () => {
      const proposed = await save(flowDoc({ id: 'test.proposed' }), 'agent');
      if (proposed.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${proposed.reason}"`);
      }
      const live = await save(flowDoc({ id: 'test.live' }));
      if (live.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${live.reason}"`);
      }
      const activeHeads = await driven.flowStore.listHeads({ status: 'active' });
      expect(activeHeads.map((head) => head.flowId)).toEqual(['test.live']);
    });
  });
});
