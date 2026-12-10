import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineCapability } from '@anvil/sdk';
import type { Flow } from '@anvil/sdk';
import { z } from 'zod';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ApprovalOrigin, ApprovalRequest } from './domain/ApprovalRequest';
import type { SignalMessage } from './domain/BusMessage';
import { SYSTEM_PING } from './domain/FactType';
import type { Fact } from './domain/Fact';
import { SYSTEM_SOURCE } from './domain/SourceRegistry';
import { Blackboard } from './application/services/Blackboard';
import { composedDriven } from './composedDriven';
import { composedDriving } from './composedDriving';
import { composedUsecases } from './composedUsecases';
import { ExtensionChangeConsumer } from './infrastructure/driving/ExtensionChangeConsumer';
import type { RecordEventInput } from './application/ports/usecases/RecordEventPort';
import type { StartFlowRunResult } from './application/ports/usecases/StartFlowRunPort';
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
    driven.db.connection.exec('BEGIN');
    try {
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
      driven.db.connection.exec('COMMIT');
    } catch (error) {
      driven.db.connection.exec('ROLLBACK');
      throw error;
    }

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

    it('cancels every open stream for one trace and leaves the rest alone', async () => {
      const first = await usecases.streamRegistry.openStream({
        traceId: 'trace-multi',
        kind: 'reply',
        openedBy: 'provider.chat',
      });
      const second = await usecases.streamRegistry.openStream({
        traceId: 'trace-multi',
        kind: 'reply',
        openedBy: 'provider.chat',
      });
      const foreign = await usecases.streamRegistry.openStream({
        traceId: 'trace-other',
        kind: 'reply',
        openedBy: 'provider.chat',
      });
      first.push('partial');

      await usecases.streamRegistry.cancelStreamsForTrace('trace-multi', 'run cancelled');
      await foreign.close({ kind: 'completed', text: 'fine' });

      const aborted = await driven.eventLog.query({ types: ['stream.aborted'] });
      expect(aborted).toHaveLength(2);
      expect(aborted[0]?.payload).toMatchObject({
        streamId: first.streamId,
        partial: 'partial',
        reason: 'run cancelled',
      });
      expect(aborted[1]?.payload).toMatchObject({ streamId: second.streamId, partial: '' });
      const completed = await driven.eventLog.query({ types: ['stream.completed'] });
      expect(completed).toHaveLength(1);
      expect(completed[0]?.payload).toMatchObject({ streamId: foreign.streamId, text: 'fine' });

      // Cancelling the same trace again touches nothing: every stream already terminated.
      await usecases.streamRegistry.cancelStreamsForTrace('trace-multi', 'again');
      const abortedAgain = await driven.eventLog.query({ types: ['stream.aborted'] });
      expect(abortedAgain).toHaveLength(2);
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

    it('answers a latest-first log query from the call context', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.latest.probe',
          description: 'Reads the latest fact of a type through the call context.',
          input: z.object({}),
          output: z.object({ latest: z.unknown() }),
          run: async (_input, ctx): Promise<{ latest: unknown }> => {
            const [latest] = await ctx.listFacts({
              types: [SYSTEM_PING.type],
              order: 'desc',
              limit: 1,
            });
            return { latest: latest?.payload };
          },
        }),
      );
      await record({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-order',
        payload: { note: 'older' },
      });
      await record({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-order',
        payload: { note: 'newest' },
      });

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.latest.probe',
        input: {},
        traceId: 'trace-order',
        grantedPermissions: [],
      });

      expect(result).toEqual({ status: 'invoked', output: { latest: { note: 'newest' } } });
    });

    it('stamps the contributing extension onto a tool the call context registers', async () => {
      driven.capabilityRegistry.register({
        ...defineCapability({
          id: 'test.tool.contributor',
          description: 'Contributes a tool through the call context.',
          input: z.object({}),
          output: z.object({ contributed: z.string() }),
          run: (_input, ctx): { contributed: string } => {
            ctx.registerTool({
              name: 'srv-1--add',
              description: 'Adds two numbers.',
              serverId: 'srv-1',
              tool: 'add',
              trustClass: 'free',
            });
            return { contributed: 'srv-1--add' };
          },
        }),
        extensionId: 'test.extension',
      });

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.tool.contributor',
        input: {},
        traceId: 'trace-tool',
        grantedPermissions: [],
      });

      expect(result.status).toBe('invoked');
      expect(driven.toolRegistry.get('srv-1--add')).toMatchObject({
        name: 'srv-1--add',
        description: 'Adds two numbers.',
        serverId: 'srv-1',
        tool: 'add',
        trustClass: 'free',
        extensionId: 'test.extension',
      });
    });

    it('reads and withdraws contributed tools through the call context', async () => {
      driven.toolRegistry.register({
        name: 'srv-2--echo',
        serverId: 'srv-2',
        tool: 'echo',
        trustClass: 'free',
        extensionId: 'test.extension',
      });
      driven.capabilityRegistry.register({
        ...defineCapability({
          id: 'test.tool.reader',
          description: 'Reads a contributed tool, then withdraws it.',
          input: z.object({}),
          output: z.object({ seen: z.unknown(), gone: z.unknown() }),
          run: (_input, ctx): { seen: unknown; gone: unknown } => {
            const seen = ctx.getTool('srv-2--echo');
            ctx.unregisterTool('srv-2--echo');
            return { seen: seen?.tool, gone: ctx.getTool('srv-2--echo') };
          },
        }),
        extensionId: 'test.extension',
      });

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.tool.reader',
        input: {},
        traceId: 'trace-tool-read',
        grantedPermissions: [],
      });

      expect(result).toEqual({ status: 'invoked', output: { seen: 'echo', gone: undefined } });
      expect(driven.toolRegistry.get('srv-2--echo')).toBeUndefined();
    });

    it('finds logged facts through the search door on the call context', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.search.probe',
          description: 'Searches the log through the call context.',
          input: z.object({ query: z.string() }),
          output: z.object({
            hits: z.array(z.object({ type: z.string(), snippet: z.string(), rank: z.number() })),
          }),
          run: async (
            input,
            ctx,
          ): Promise<{ hits: { type: string; snippet: string; rank: number }[] }> => {
            const hits = await ctx.searchFacts({
              query: input.query,
              types: [SYSTEM_PING.type],
              limit: 5,
            });
            return {
              hits: hits.map((hit) => ({
                type: hit.fact.type,
                snippet: hit.snippet,
                rank: hit.rank,
              })),
            };
          },
        }),
      );
      await record({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-search',
        payload: { note: 'findable needle' },
      });

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.search.probe',
        input: { query: 'needle' },
        traceId: 'trace-search-call',
        grantedPermissions: [],
      });

      expect(result.status).toBe('invoked');
      const output = result.status === 'invoked' ? result.output : undefined;
      const hits =
        (output as { hits?: { type: string; snippet: string; rank: number }[] } | undefined)
          ?.hits ?? [];
      expect(hits).toHaveLength(1);
      expect(hits[0]?.type).toBe(SYSTEM_PING.type);
      expect(hits[0]?.snippet).toContain('needle');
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

    it('fails a capability outside any extension that tries to feed views', async () => {
      const feeding = defineCapability({
        id: 'test.feeding',
        description: 'Feeds views it does not have.',
        input: z.object({}),
        output: z.object({ ok: z.boolean() }),
        run: (_input, ctx) => {
          ctx.feedViews({ key: 'any', data: {} });
          return { ok: true };
        },
      });
      driven.capabilityRegistry.register(feeding);

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.feeding',
        input: {},
        traceId: 'trace-feed',
        grantedPermissions: [],
      });

      expect(result).toEqual({
        status: 'failed',
        error: 'test.feeding belongs to no extension, so it has no views to feed',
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

    it('refuses a save whose http route another active flow already owns', async () => {
      const httpFlow = (id: string, method: string, path: string) =>
        flowDoc({
          id,
          trigger: { kind: 'http', method, path },
          nodes: [{ id: 'echo', capability: 'system.echo' }],
          edges: [],
        });
      const owner = await save(httpFlow('hooks.owner', 'POST', '/hooks/duel'));
      if (owner.status === 'rejected') {
        throw new Error(`expected the owner save to succeed, got "${owner.reason}"`);
      }

      const intruder = await save(httpFlow('hooks.intruder', 'POST', '/hooks/duel'));
      if (intruder.status !== 'rejected') {
        throw new Error('expected the intruder save to be rejected');
      }
      expect(intruder.reason).toContain('/hooks/duel');
      expect(intruder.reason).toContain('hooks.owner');
      expect(await driven.flowStore.findHead('hooks.intruder')).toBeUndefined();
      const [rejected] = await driven.eventLog.query({ types: ['flow.rejected'] });
      expect(rejected?.payload).toMatchObject({ flowId: 'hooks.intruder' });

      const agent = await save(httpFlow('hooks.agent', 'POST', '/hooks/duel'), 'agent');
      expect(agent.status).toBe('rejected');

      const otherMethod = await save(httpFlow('hooks.get', 'GET', '/hooks/duel'));
      expect(otherMethod.status).toBe('saved');

      const otherPath = await save(httpFlow('hooks.other', 'POST', '/hooks/other'));
      expect(otherPath.status).toBe('saved');

      const reSave = await save(httpFlow('hooks.owner', 'POST', '/hooks/duel'));
      expect(reSave.status).toBe('noop');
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

    it('accepts a six-field cron expression with the second first', async () => {
      const good = await save(
        flowDoc({ id: 'test.cron6', trigger: { kind: 'cron', cron: '*/30 * * * * *' } }),
      );
      if (good.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${good.reason}"`);
      }
      expect(good.head.status).toBe('active');
    });

    it('rejects a five-field hour above 23', async () => {
      const result = await save(
        flowDoc({ id: 'test.cron-hour', trigger: { kind: 'cron', cron: '0 30 * * *' } }),
      );
      if (result.status !== 'rejected') {
        throw new Error('expected the save to be rejected');
      }
      expect(result.reason).toContain('out of range');
    });

    it('accepts a timezone on a schedule trigger and rejects an unknown one', async () => {
      const good = await save(
        flowDoc({
          id: 'test.cron-tz',
          trigger: { kind: 'cron', cron: '30 2 * * *', tz: 'Europe/Warsaw' },
        }),
      );
      if (good.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${good.reason}"`);
      }
      const bad = await save(
        flowDoc({
          id: 'test.cron-badtz',
          trigger: { kind: 'cron', cron: '30 2 * * *', tz: 'Mars/Olympus' },
        }),
      );
      if (bad.status !== 'rejected') {
        throw new Error('expected the save to be rejected');
      }
      expect(bad.reason).toContain('unknown timezone');
    });

    it('rejects an unparseable once instant', async () => {
      const result = await save(
        flowDoc({ id: 'test.once-bad', trigger: { kind: 'once', once: 'not a moment' } }),
      );
      if (result.status !== 'rejected') {
        throw new Error('expected the save to be rejected');
      }
      expect(result.reason).toContain('unparseable instant');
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
      if (result.status === 'pending') {
        throw new Error('expected activation, but the gate turned it into a proposal');
      }
      if (result.status === 'rejected') {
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

  describe('the flow engine', () => {
    const field = (value: unknown, name: string): unknown =>
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[name]
        : undefined;

    const save = (flow: Flow): Promise<Awaited<ReturnType<typeof usecases.saveFlow.saveFlow>>> =>
      usecases.saveFlow.saveFlow({ flow, author: 'human', traceId: 'trace-engine' });

    it('runs a three-node flow end to end and renders its trace as a waterfall', async () => {
      const saved = await save({
        id: 'engine.waterfall',
        name: 'Waterfall',
        trigger: { kind: 'manual' },
        nodes: [
          { id: 'now', capability: 'system.now' },
          { id: 'echo', capability: 'system.echo' },
          { id: 'again', capability: 'system.echo' },
        ],
        edges: [
          { from: { node: 'now' }, to: { node: 'echo', input: 'text' } },
          { from: { node: 'echo', output: 'echoed' }, to: { node: 'again', input: 'text' } },
        ],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.waterfall' });
      if (result.status !== 'completed') {
        throw new Error(`expected the run to complete, got "${result.status}"`);
      }
      const facts = await driven.eventLog.query({ traceId: result.run.traceId });
      const types = facts.map((fact) => fact.type);
      expect(types[0]).toBe('flow.run.started');
      expect(types.at(-1)).toBe('flow.run.completed');
      expect(types.filter((type) => type === 'node.started')).toHaveLength(3);
      expect(types.filter((type) => type === 'node.finished')).toHaveLength(3);
      expect(types.filter((type) => type === 'capability.invoked')).toHaveLength(3);
    });

    it('keeps a triggered run under the trigger trace so one turn is one waterfall', async () => {
      const saved = await save({
        id: 'engine.triggered',
        name: 'Triggered',
        trigger: { kind: 'event', type: SYSTEM_PING.type },
        nodes: [{ id: 'now', capability: 'system.now' }],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const trigger = await record({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-triggered',
        payload: {},
      });
      const result = await usecases.startFlowRun.startFlowRun({
        flowId: 'engine.triggered',
        fact: trigger,
      });
      if (result.status !== 'completed') {
        throw new Error(`expected the run to complete, got "${result.status}"`);
      }
      const types = (await driven.eventLog.query({ traceId: trigger.traceId })).map(
        (fact) => fact.type,
      );
      expect(types[0]).toBe(SYSTEM_PING.type);
      expect(types).toContain('flow.run.started');
      expect(types.at(-1)).toBe('flow.run.completed');
    });

    it('runs a branching graph in declaration order', async () => {
      const saved = await save({
        id: 'engine.branching',
        name: 'Branching',
        trigger: { kind: 'manual' },
        nodes: [
          { id: 'source', capability: 'system.echo', params: { text: 'branching' } },
          { id: 'branch-a', capability: 'system.echo' },
          { id: 'branch-b', capability: 'system.echo' },
        ],
        edges: [
          {
            from: { node: 'source', output: 'echoed' },
            to: { node: 'branch-a', input: 'text' },
          },
          {
            from: { node: 'source', output: 'echoed' },
            to: { node: 'branch-b', input: 'text' },
          },
        ],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.branching' });
      if (result.status !== 'completed') {
        throw new Error(`expected the run to complete, got "${result.status}"`);
      }
      const facts = await driven.eventLog.query({ traceId: result.run.traceId });
      const started = facts
        .filter((fact) => fact.type === 'node.started')
        .map((fact) => field(fact.payload, 'nodeId'));
      expect(started).toEqual(['source', 'branch-a', 'branch-b']);
    });

    it('resolves a binding node from the value an edge delivers', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.bindingTarget',
          description: 'Proves a bound invocation reached it.',
          input: z.object({ modelRef: z.string() }),
          output: z.object({ hit: z.literal(true) }),
          run: (): { hit: true } => ({ hit: true }),
        }),
      );
      const saved = await save({
        id: 'engine.binding',
        name: 'Binding',
        trigger: { kind: 'manual' },
        nodes: [
          { id: 'seed', capability: 'system.echo', params: { text: 'test.bindingTarget' } },
          { id: 'bound', binding: '$input.modelRef' },
        ],
        edges: [
          {
            from: { node: 'seed', output: 'echoed' },
            to: { node: 'bound', input: 'modelRef' },
          },
        ],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.binding' });
      if (result.status !== 'completed') {
        throw new Error(`expected the run to complete, got "${result.status}"`);
      }
      const facts = await driven.eventLog.query({ traceId: result.run.traceId });
      const invoked = facts
        .filter((fact) => fact.type === 'capability.invoked')
        .map((fact) => field(fact.payload, 'capabilityId'));
      expect(invoked).toEqual(['system.echo', 'test.bindingTarget']);
    });

    it('invokes two different capabilities from one flow document via $fact', async () => {
      for (const which of ['one', 'two'] as const) {
        driven.capabilityRegistry.register(
          defineCapability({
            id: `test.model.${which}`,
            description: `Answers the ${which} model.`,
            input: z.object({}),
            output: z.object({ which: z.literal(which) }),
            run: () => ({ which }),
          }),
        );
      }
      const saved = await save({
        id: 'engine.fact',
        name: 'Fact binding',
        trigger: { kind: 'manual' },
        nodes: [{ id: 'bound', binding: '$fact.payload.modelRef' }],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const first = await usecases.startFlowRun.startFlowRun({
        flowId: 'engine.fact',
        fact: {
          id: 'fact-request-one',
          seq: 1,
          time: new Date().toISOString(),
          type: 'app.request',
          source: 'system',
          traceId: 'trace-caller',
          payload: { modelRef: 'test.model.one' },
        },
      });
      if (first.status !== 'completed') {
        throw new Error(`expected the first run to complete, got "${first.status}"`);
      }
      const second = await usecases.startFlowRun.startFlowRun({
        flowId: 'engine.fact',
        fact: {
          id: 'fact-request-two',
          seq: 2,
          time: new Date().toISOString(),
          type: 'app.request',
          source: 'system',
          traceId: 'trace-caller-two',
          payload: { modelRef: 'test.model.two' },
        },
      });
      if (second.status !== 'completed') {
        throw new Error(`expected the second run to complete, got "${second.status}"`);
      }
      const firstInvoked = await driven.eventLog.query({
        traceId: first.run.traceId,
        types: ['capability.invoked'],
      });
      expect(firstInvoked[0]?.payload).toMatchObject({ capabilityId: 'test.model.one' });
      const secondInvoked = await driven.eventLog.query({
        traceId: second.run.traceId,
        types: ['capability.invoked'],
      });
      expect(secondInvoked[0]?.payload).toMatchObject({ capabilityId: 'test.model.two' });
    });

    it('hands the trigger fact and a read-only log query to the node capability', async () => {
      driven.typeRegistry.register({
        type: 'test.probed',
        description: 'The probe reports what its context exposed.',
        defaultPriority: 'normal',
      });
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.context.probe',
          description: 'Reports the trigger fact and a log query through an emitted fact.',
          input: z.object({}),
          output: z.object({ probed: z.literal(true) }),
          run: async (_input, ctx): Promise<{ probed: true }> => {
            const tail = await ctx.listFacts({ types: [SYSTEM_PING.type], limit: 3 });
            await ctx.emit({
              type: 'test.probed',
              payload: {
                triggerType: ctx.triggerFact?.type,
                triggerPayload: ctx.triggerFact?.payload,
                tailTypes: tail.map((fact) => fact.type),
              },
            });
            return { probed: true };
          },
        }),
      );
      const saved = await save({
        id: 'engine.context',
        name: 'Context probe',
        trigger: { kind: 'event', type: 'chat.prompt' },
        nodes: [{ id: 'probe', capability: 'test.context.probe' }],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      await record({
        type: SYSTEM_PING.type,
        source: SYSTEM_SOURCE,
        traceId: 'trace-viewer',
        payload: { note: 'before the run' },
      });
      const result = await usecases.startFlowRun.startFlowRun({
        flowId: 'engine.context',
        fact: {
          id: 'fact-prompt',
          seq: 1,
          time: new Date().toISOString(),
          type: 'chat.prompt',
          source: 'view',
          traceId: 'trace-viewer',
          payload: { text: 'hello', modelRef: 'provider.chat' },
        },
      });
      if (result.status !== 'completed') {
        throw new Error(`expected the run to complete, got "${result.status}"`);
      }
      const probed = await driven.eventLog.query({ types: ['test.probed'] });
      expect(probed).toHaveLength(1);
      expect(probed[0]?.payload).toMatchObject({
        triggerType: 'chat.prompt',
        triggerPayload: { text: 'hello', modelRef: 'provider.chat' },
        tailTypes: ['system.ping'],
      });
    });

    it('fails the node when a $fact binding has no triggering fact', async () => {
      const saved = await save({
        id: 'engine.noFact',
        name: 'No fact',
        trigger: { kind: 'manual' },
        nodes: [{ id: 'bound', binding: '$fact.payload.modelRef' }],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.noFact' });
      if (result.status !== 'failed') {
        throw new Error(`expected the run to fail, got "${result.status}"`);
      }
      expect(result.error).toContain('resolved to no capability id');
      const facts = await driven.eventLog.query({ traceId: result.run.traceId });
      expect(facts.filter((fact) => fact.type === 'node.failed')).toHaveLength(1);
      expect(facts.filter((fact) => fact.type === 'node.started')).toHaveLength(0);
      expect(facts.filter((fact) => fact.type === 'capability.invoked')).toHaveLength(0);
    });

    it('shares one blackboard across the nodes of a run', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.boardWrite',
          description: 'Puts a token on the run blackboard.',
          input: z.object({}),
          output: z.object({ ok: z.literal(true) }),
          run: (_input, ctx): { ok: true } => {
            ctx.set('token', 'run-42');
            return { ok: true };
          },
        }),
      );
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.boardRead',
          description: 'Emits whatever token the run blackboard carries.',
          input: z.object({}),
          output: z.object({ ok: z.literal(true) }),
          run: async (_input, ctx): Promise<{ ok: true }> => {
            const token = ctx.get('token');
            await ctx.emit({
              type: 'system.ping',
              payload: { token: typeof token === 'string' ? token : 'absent' },
            });
            return { ok: true };
          },
        }),
      );
      const saved = await save({
        id: 'engine.board',
        name: 'Board',
        trigger: { kind: 'manual' },
        nodes: [
          { id: 'write', capability: 'test.boardWrite' },
          { id: 'read', capability: 'test.boardRead' },
        ],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.board' });
      if (result.status !== 'completed') {
        throw new Error(`expected the run to complete, got "${result.status}"`);
      }
      const pings = await driven.eventLog.query({
        traceId: result.run.traceId,
        types: ['system.ping'],
      });
      expect(pings[0]?.payload).toEqual({ token: 'run-42' });
    });

    it('fails the run before any node when the seeded graph is unsound', async () => {
      const flow: Flow = {
        id: 'engine.unsound',
        name: 'Unsound',
        trigger: { kind: 'manual' },
        nodes: [{ id: 'a', capability: 'system.echo', params: { text: 'x' } }],
        edges: [{ from: { node: 'a' }, to: { node: 'ghost', input: 'text' } }],
      };
      const revision = await driven.flowStore.appendRevision({
        flow,
        status: 'active',
        author: 'human',
      });
      await driven.flowStore.setHead({
        flowId: 'engine.unsound',
        revisionId: revision.revisionId,
        status: 'active',
      });
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.unsound' });
      if (result.status !== 'failed') {
        throw new Error(`expected the run to fail, got "${result.status}"`);
      }
      const facts = await driven.eventLog.query({ traceId: result.run.traceId });
      expect(facts.map((fact) => fact.type)).toEqual(['flow.run.started', 'flow.run.failed']);
      expect(facts[1]?.payload).toMatchObject({
        nodeId: '',
        error: 'edge references undeclared node "ghost"',
      });
    });

    it('cancels mid-run and closes with the last completed node', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.slowNode',
          description: 'Takes long enough to be interrupted.',
          input: z.object({ message: z.string() }),
          output: z.object({ ok: z.literal(true), message: z.string() }),
          run: async (input: { message: string }): Promise<{ ok: true; message: string }> => {
            await new Promise((resolve) => setTimeout(resolve, 150));
            return { ok: true, message: input.message };
          },
        }),
      );
      const saved = await save({
        id: 'engine.cancel',
        name: 'Cancel',
        trigger: { kind: 'manual' },
        nodes: [
          { id: 'fast', capability: 'system.echo', params: { text: 'x' } },
          { id: 'slow', capability: 'test.slowNode' },
          { id: 'never', capability: 'system.echo', params: { text: 'y' } },
        ],
        edges: [
          { from: { node: 'fast', output: 'echoed' }, to: { node: 'slow', input: 'message' } },
          { from: { node: 'slow', output: 'message' }, to: { node: 'never', input: 'text' } },
        ],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const runPromise = usecases.startFlowRun.startFlowRun({ flowId: 'engine.cancel' });
      // Wait until the slow node is actually running, so cancellation lands mid-node.
      let slowStarted = false;
      for (let attempt = 0; attempt < 100 && !slowStarted; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        const nodeStarts = await driven.eventLog.query({ types: ['node.started'] });
        slowStarted = nodeStarts.some((fact) => field(fact.payload, 'nodeId') === 'slow');
      }
      if (!slowStarted) {
        throw new Error('the slow node never started');
      }
      const [started] = await driven.eventLog.query({ types: ['flow.run.started'] });
      const runId = field(started?.payload, 'runId');
      if (typeof runId !== 'string') {
        throw new Error('the run never started');
      }
      const cancel = await usecases.cancelRun.cancelRun({ runId, reason: 'test stop' });
      expect(cancel.status).toBe('cancelled');
      const result = await runPromise;
      if (result.status !== 'cancelled') {
        throw new Error(`expected the run to be cancelled, got "${result.status}"`);
      }
      const cancelled = await driven.eventLog.query({
        traceId: result.run.traceId,
        types: ['flow.run.cancelled'],
      });
      expect(cancelled[0]?.payload).toMatchObject({
        reason: 'test stop',
        lastCompletedNodeId: 'slow',
      });
    });

    it('cancelling a run aborts its open streams and closes the run, not the failure', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.streamingNode',
          description: 'Streams text, then fails when its signal aborts.',
          input: z.object({}),
          output: z.object({ ok: z.literal(true) }),
          run: async (_input, ctx): Promise<{ ok: true }> => {
            const stream = await ctx.openStream({ kind: 'reply' });
            stream.push('hello ');
            stream.push('world');
            await new Promise((_resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('stream node timed out')), 3_000);
              ctx.signal.addEventListener(
                'abort',
                () => {
                  clearTimeout(timer);
                  reject(new Error('producer aborted'));
                },
                { once: true },
              );
            });
            return { ok: true };
          },
        }),
      );
      const saved = await save({
        id: 'engine.streamCancel',
        name: 'Stream cancel',
        trigger: { kind: 'manual' },
        nodes: [{ id: 'stream', capability: 'test.streamingNode' }],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const runPromise = usecases.startFlowRun.startFlowRun({ flowId: 'engine.streamCancel' });
      // Wait until the stream is actually open, so cancellation lands mid-stream.
      let opened = false;
      for (let attempt = 0; attempt < 100 && !opened; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        opened = (await driven.eventLog.query({ types: ['stream.started'] })).length > 0;
      }
      if (!opened) {
        throw new Error('the stream never opened');
      }
      const [started] = await driven.eventLog.query({ types: ['flow.run.started'] });
      const runId = field(started?.payload, 'runId');
      if (typeof runId !== 'string') {
        throw new Error('the run never started');
      }
      const cancel = await usecases.cancelRun.cancelRun({ runId, reason: 'stop pressed' });
      expect(cancel.status).toBe('cancelled');
      const result = await runPromise;
      if (result.status !== 'cancelled') {
        throw new Error(`expected the run to be cancelled, got "${result.status}"`);
      }
      // The terminal fact is written by the abort watcher, a promise away from the close.
      let abortedFacts: Fact[] = [];
      for (let attempt = 0; attempt < 100 && abortedFacts.length === 0; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        abortedFacts = await driven.eventLog.query({
          traceId: result.run.traceId,
          types: ['stream.aborted'],
        });
      }
      expect(abortedFacts).toHaveLength(1);
      expect(abortedFacts[0]?.payload).toMatchObject({
        kind: 'reply',
        partial: 'hello world',
        reason: 'stop pressed',
      });
      const cancelled = await driven.eventLog.query({
        traceId: result.run.traceId,
        types: ['flow.run.cancelled'],
      });
      expect(cancelled[0]?.payload).toMatchObject({ reason: 'stop pressed' });
    });

    it('rejects a run of an unknown flow or one without an active head', async () => {
      expect(await usecases.startFlowRun.startFlowRun({ flowId: 'engine.ghost' })).toEqual({
        status: 'rejected',
        reason: 'unknownFlow',
      });
      const proposed = await usecases.saveFlow.saveFlow({
        flow: {
          id: 'engine.proposed',
          name: 'Proposed',
          trigger: { kind: 'manual' },
          nodes: [{ id: 'echo', capability: 'system.echo', params: { text: 'x' } }],
          edges: [],
        },
        author: 'agent',
        traceId: 'trace-engine',
      });
      if (proposed.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${proposed.reason}"`);
      }
      expect(await usecases.startFlowRun.startFlowRun({ flowId: 'engine.proposed' })).toEqual({
        status: 'rejected',
        reason: 'flowNotActive',
      });
    });

    it('rejects cancelling an unknown run', async () => {
      expect(await usecases.cancelRun.cancelRun({ runId: 'run-ghost' })).toEqual({
        status: 'rejected',
        reason: 'unknownRun',
      });
    });

    it('retries a failing invocation and completes when an attempt succeeds', async () => {
      let attempts = 0;
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.flaky',
          description: 'Fails until its third attempt.',
          input: z.object({}),
          output: z.object({ ok: z.literal(true) }),
          run: (): { ok: true } => {
            attempts += 1;
            if (attempts < 3) {
              throw new Error(`attempt ${attempts} failed`);
            }
            return { ok: true };
          },
        }),
      );
      const saved = await save({
        id: 'engine.retry',
        name: 'Retry',
        trigger: { kind: 'manual' },
        nodes: [{ id: 'flaky', capability: 'test.flaky', onError: 'retry' }],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.retry' });
      if (result.status !== 'completed') {
        throw new Error(`expected the run to complete, got "${result.status}"`);
      }
      expect(attempts).toBe(3);
      const facts = await driven.eventLog.query({ traceId: result.run.traceId });
      expect(facts.filter((fact) => fact.type === 'capability.failed')).toHaveLength(2);
      expect(facts.filter((fact) => fact.type === 'node.started')).toHaveLength(1);
      expect(facts.filter((fact) => fact.type === 'node.finished')).toHaveLength(1);
    });

    it('fails the run once the bounded retry attempts are exhausted', async () => {
      let attempts = 0;
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.alwaysFails',
          description: 'Fails every attempt.',
          input: z.object({}),
          output: z.object({ ok: z.literal(true) }),
          run: (): { ok: true } => {
            attempts += 1;
            throw new Error(`attempt ${attempts} failed`);
          },
        }),
      );
      const saved = await save({
        id: 'engine.exhausted',
        name: 'Exhausted',
        trigger: { kind: 'manual' },
        nodes: [{ id: 'flaky', capability: 'test.alwaysFails', onError: 'retry' }],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.exhausted' });
      if (result.status !== 'failed') {
        throw new Error(`expected the run to fail, got "${result.status}"`);
      }
      expect(attempts).toBe(3);
      expect(result.error).toContain('attempt 3 failed');
      const facts = await driven.eventLog.query({ traceId: result.run.traceId });
      expect(facts.filter((fact) => fact.type === 'capability.failed')).toHaveLength(3);
      expect(facts.filter((fact) => fact.type === 'node.failed')).toHaveLength(1);
    });

    it('fails explicitly when an errorEdge node fails, because error edges do not run yet', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.throws',
          description: 'Always throws.',
          input: z.object({}),
          output: z.object({ ok: z.literal(true) }),
          run: (): { ok: true } => {
            throw new Error('no route for you');
          },
        }),
      );
      const saved = await save({
        id: 'engine.errorEdge',
        name: 'Error edge',
        trigger: { kind: 'manual' },
        nodes: [{ id: 'risky', capability: 'test.throws', onError: 'errorEdge' }],
        edges: [],
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.errorEdge' });
      if (result.status !== 'failed') {
        throw new Error(`expected the run to fail, got "${result.status}"`);
      }
      expect(result.error).toContain('error edges are not executable yet');
      expect(result.error).toContain('no route for you');
    });

    it('runs a 1000-node chain end to end', async () => {
      const nodes = Array.from({ length: 1000 }, (_unused, index) =>
        index === 0
          ? { id: 'n0', capability: 'system.echo', params: { text: 'chain' } }
          : { id: `n${index}`, capability: 'system.echo' },
      );
      const edges = Array.from({ length: 999 }, (_unused, index) => ({
        from: { node: `n${index}`, output: 'echoed' },
        to: { node: `n${index + 1}`, input: 'text' },
      }));
      const saved = await save({
        id: 'engine.chain',
        name: 'Chain',
        trigger: { kind: 'manual' },
        nodes,
        edges,
      });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      const startedAt = Date.now();
      const result = await usecases.startFlowRun.startFlowRun({ flowId: 'engine.chain' });
      const elapsedMs = Date.now() - startedAt;
      if (result.status !== 'completed') {
        throw new Error(`expected the run to complete, got "${result.status}"`);
      }
      // The smoke: a thousand nodes complete without hanging or losing a fact. The log
      // pages at 1000, so the count is collected across pages.
      expect(elapsedMs).toBeLessThan(10_000);
      const collected: Fact[] = [];
      let after: number | undefined;
      for (;;) {
        const page = await driven.eventLog.query({
          traceId: result.run.traceId,
          after,
          limit: 1000,
        });
        for (const fact of page) {
          collected.push(fact);
        }
        const last = page.at(-1);
        if (page.length < 1000 || !last) {
          break;
        }
        after = last.seq;
      }
      expect(collected.filter((fact) => fact.type === 'node.finished')).toHaveLength(1000);
      expect(collected.filter((fact) => fact.type === 'capability.invoked')).toHaveLength(1000);
    }, 60_000);
  });

  describe('the fact consumer', () => {
    const saveEventFlow = (id: string, type: string) =>
      usecases.saveFlow.saveFlow({
        flow: {
          id,
          name: id,
          trigger: { kind: 'event', type },
          nodes: [{ id: 'echo', capability: 'system.echo', params: { text: id } }],
          edges: [],
        },
        author: 'human',
        traceId: 'trace-consume',
      });

    it('fans one fact out to every active flow whose event trigger matches', async () => {
      for (const [id, type] of [
        ['consume.first', 'system.ping'],
        ['consume.second', 'system.*'],
        ['consume.other', 'app.request'],
      ] as const) {
        const saved = await saveEventFlow(id, type);
        if (saved.status === 'rejected') {
          throw new Error(`expected the save to succeed, got "${saved.reason}"`);
        }
      }
      composedDriving(usecases, driven);
      const emitted = await usecases.eventBus.emit({
        type: 'system.ping',
        source: SYSTEM_SOURCE,
        traceId: 'trace-trigger',
        payload: { note: 'fan-out' },
      });
      if (emitted.status !== 'recorded') {
        throw new Error(`expected the fact to be recorded, got "${emitted.reason}"`);
      }
      // Runs start after the fact dispatches, so their completion is polled for.
      let completed: Fact[] = [];
      for (let attempt = 0; attempt < 100; attempt += 1) {
        completed = await driven.eventLog.query({ types: ['flow.run.completed'] });
        if (completed.length === 2) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(completed).toHaveLength(2);
      const started = await driven.eventLog.query({ types: ['flow.run.started'] });
      expect(started.map((fact) => fact.payload)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ flowId: 'consume.first' }),
          expect.objectContaining({ flowId: 'consume.second' }),
        ]),
      );
    });

    it('starts no run for a fact no event trigger matches', async () => {
      const saved = await saveEventFlow('consume.silent', 'app.request');
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      composedDriving(usecases, driven);
      await usecases.eventBus.emit({
        type: 'system.ping',
        source: SYSTEM_SOURCE,
        traceId: 'trace-trigger',
        payload: { note: 'unwatched' },
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(await driven.eventLog.query({ types: ['flow.run.started'] })).toHaveLength(0);
    });
  });

  describe('the extension engine', () => {
    const manifestOf = (
      id: string,
      capabilityIds: string[],
      permissions?: string[],
      flows?: unknown[],
      api = '^1',
    ): string =>
      JSON.stringify({
        id,
        version: '1.0.0',
        api,
        ...(permissions === undefined ? {} : { permissions }),
        contributions: {
          capabilities: capabilityIds,
          ...(flows === undefined ? {} : { flows }),
        },
      });

    const flowDoc = (id: string, capabilityId: string): unknown => ({
      id,
      name: 'Extension flow',
      trigger: { kind: 'manual' },
      nodes: [{ id: 'echo', capability: capabilityId, params: { text: 'hello' } }],
      edges: [],
    });

    const moduleOf = (
      id: string,
      capabilityId: string,
      permissions?: string[],
      settings?: string,
    ): string =>
      `import { defineCapability, defineExtension, z } from '@anvil/sdk';

const capability = defineCapability({
  id: '${capabilityId}',
  description: 'A demo capability.',
  input: z.object({ text: z.string() }),
  output: z.object({ text: z.string() }),
${permissions === undefined ? '' : `  permissions: [${permissions.map((token) => `'${token}'`).join(', ')}],\n`}  run: (input) => ({ text: 'demo: ' + input.text }),
});

export default defineExtension({
  id: '${id}',
  version: '1.0.0',
  api: '^1',
${settings === undefined ? '' : `  settings: ${settings},\n`}  capabilities: [capability],
});
`;

    async function until(
      predicate: () => boolean | Promise<boolean>,
      timeoutMs = 3000,
    ): Promise<void> {
      const deadline = Date.now() + timeoutMs;
      while (!(await predicate())) {
        if (Date.now() > deadline) {
          throw new Error('timed out waiting for the condition');
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }

    function dropExtension(
      root: string,
      id: string,
      capabilityId: string,
      permissions?: string[],
      flows?: unknown[],
      api?: string,
    ): string {
      mkdirSync(root, { recursive: true });
      const directory = mkdtempSync(join(root, `${id.replaceAll('.', '-')}-`));
      writeFileSync(
        join(directory, 'anvil.extension.json'),
        manifestOf(id, [capabilityId], permissions, flows, api),
      );
      writeFileSync(join(directory, 'index.js'), moduleOf(id, capabilityId, permissions));
      return directory;
    }

    it('stays pending until approved, then registers and invokes', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(root, 'demo.pending', 'demo.pending.echo');

      const pending = await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-ext',
      });
      expect(pending).toEqual([
        {
          extensionId: 'demo.pending',
          directory: userDirectory,
          status: 'pending',
          version: '1.0.0',
        },
      ]);
      expect(driven.capabilityRegistry.get('demo.pending.echo')).toBeUndefined();

      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.pending',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }
      expect(driven.capabilityRegistry.get('demo.pending.echo')).toBeDefined();
      const afterApproval = await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-ext',
      });
      expect(afterApproval.map((extension) => extension.status)).toEqual(['approved']);
      const facts = await driven.eventLog.query({
        types: ['extension.approved', 'extension.loaded'],
      });
      expect(facts.map((fact) => fact.type)).toEqual(['extension.approved', 'extension.loaded']);

      const invoked = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'demo.pending.echo',
        input: { text: 'hello' },
        traceId: 'trace-ext',
        grantedPermissions: [],
      });
      expect(invoked).toEqual({ status: 'invoked', output: { text: 'demo: hello' } });
    });

    it('installs the flows before the loaded fact, so they hear their own load', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(
        root,
        'demo.loadedlistener',
        'demo.loadedlistener.echo',
        undefined,
        [
          {
            id: 'ext.loadedlistener.flow',
            name: 'Hears its own load',
            trigger: {
              kind: 'event',
              type: 'extension.loaded',
              filter: { extensionId: 'demo.loadedlistener' },
            },
            nodes: [
              { id: 'echo', capability: 'demo.loadedlistener.echo', params: { text: 'hello' } },
            ],
            edges: [],
          },
        ],
      );
      composedDriving(usecases, driven);
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.loadedlistener',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'first-party',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }
      // Runs start after the fact dispatches, so their start is polled for.
      let started: Fact[] = [];
      for (let attempt = 0; attempt < 100; attempt += 1) {
        started = await driven.eventLog.query({ types: ['flow.run.started'] });
        if (started.length > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(started.map((fact) => fact.payload)).toEqual(
        expect.arrayContaining([expect.objectContaining({ flowId: 'ext.loadedlistener.flow' })]),
      );
    });

    it('rejects an invocation whose permission the caller did not grant', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(root, 'demo.guarded', 'demo.guarded.write', ['log.emit']);
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.guarded',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }

      const refused = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'demo.guarded.write',
        input: { text: 'hello' },
        traceId: 'trace-ext',
        grantedPermissions: [],
      });
      expect(refused).toEqual({ status: 'rejected', reason: 'missingPermission' });

      const allowed = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'demo.guarded.write',
        input: { text: 'hello' },
        traceId: 'trace-ext',
        grantedPermissions: ['log.emit'],
      });
      expect(allowed.status).toBe('invoked');
      expect(await driven.eventLog.query({ types: ['capability.rejected'] })).toHaveLength(1);
    });

    const settingsExtensionOf = (root: string): string => {
      mkdirSync(root, { recursive: true });
      const userDirectory = mkdtempSync(join(root, 'demo-settings-'));
      writeFileSync(
        join(userDirectory, 'anvil.extension.json'),
        manifestOf('demo.settings', ['demo.settings.read']),
      );
      writeFileSync(
        join(userDirectory, 'index.js'),
        `import { defineCapability, defineExtension, z } from '@anvil/sdk';

const schema = z.object({ baseUrl: z.string() });

const capability = defineCapability({
  id: 'demo.settings.read',
  description: 'Reads the saved settings.',
  input: z.object({}),
  output: z.object({ baseUrl: z.string() }),
  run: (_input, ctx) => ({ baseUrl: schema.parse(ctx.settings).baseUrl }),
});

export default defineExtension({
  id: 'demo.settings',
  version: '1.0.0',
  api: '^1',
  settings: schema,
  capabilities: [capability],
});
`,
      );
      return userDirectory;
    };

    it('hands a capability its extension saved settings', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = settingsExtensionOf(root);

      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.settings',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }

      const saved = await usecases.saveExtensionSettings.saveExtensionSettings({
        extensionId: 'demo.settings',
        values: { baseUrl: 'http://127.0.0.1:9911' },
      });
      expect(saved).toEqual({ status: 'saved' });

      const invoked = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'demo.settings.read',
        input: {},
        traceId: 'trace-ext',
        grantedPermissions: [],
      });
      expect(invoked).toEqual({
        status: 'invoked',
        output: { baseUrl: 'http://127.0.0.1:9911' },
      });
    });

    it('fails a capability that parses settings nobody saved', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = settingsExtensionOf(root);

      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.settings',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }

      const invoked = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'demo.settings.read',
        input: {},
        traceId: 'trace-ext',
        grantedPermissions: [],
      });
      expect(invoked.status).toBe('failed');
    });

    it('returns an extension to pending when any byte changes', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(root, 'demo.alter', 'demo.alter.echo');
      await usecases.approveExtension.approveExtension({
        extensionId: 'demo.alter',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      writeFileSync(
        join(userDirectory, 'index.js'),
        moduleOf('demo.alter', 'demo.alter.echo').replace('demo: ', 'tampered: '),
      );

      const afterModule = await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-ext',
      });
      expect(afterModule.map((extension) => extension.status)).toEqual(['pending']);

      await usecases.approveExtension.approveExtension({
        extensionId: 'demo.alter',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      writeFileSync(
        join(userDirectory, 'anvil.extension.json'),
        manifestOf('demo.alter', ['demo.alter.echo']).replace('"1.0.0"', '"1.0.1"'),
      );

      const afterManifest = await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-ext',
      });
      expect(afterManifest.map((extension) => extension.status)).toEqual(['pending']);
    });

    it('loads nothing while the approval registry is empty', async () => {
      const root = join(directory, 'user-extensions');
      dropExtension(root, 'demo.one', 'demo.one.echo');
      dropExtension(root, 'demo.two', 'demo.two.echo');

      const found = await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-ext',
      });
      expect(found.map((extension) => extension.extensionId)).toEqual(['demo.one', 'demo.two']);
      expect(found.every((extension) => extension.status === 'pending')).toBe(true);
      expect(await driven.extensionFolder.getLoaded('demo.one')).toBeUndefined();
      expect(await driven.extensionFolder.getLoaded('demo.two')).toBeUndefined();
      expect(driven.capabilityRegistry.get('demo.one.echo')).toBeUndefined();
      expect(driven.capabilityRegistry.get('demo.two.echo')).toBeUndefined();
    });

    it('reports an invalid manifest with a fact and keeps scanning', async () => {
      const root = join(directory, 'user-extensions');
      const broken = join(root, 'demo.broken');
      mkdirSync(broken, { recursive: true });
      writeFileSync(join(broken, 'anvil.extension.json'), '{ not json');
      writeFileSync(join(broken, 'index.js'), moduleOf('demo.broken', 'demo.broken.echo'));
      const good = dropExtension(root, 'demo.good', 'demo.good.echo');

      const found = await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-ext',
      });
      expect(found).toEqual([
        {
          extensionId: 'demo.broken',
          directory: broken,
          status: 'invalid',
          invalidReason: 'manifestInvalid',
        },
        { extensionId: 'demo.good', directory: good, status: 'pending', version: '1.0.0' },
      ]);
      const invalid = await driven.eventLog.query({ types: ['extension.invalid'] });
      expect(invalid).toHaveLength(1);
      expect(invalid[0]?.payload).toEqual({
        extensionId: 'demo.broken',
        reason: 'manifestInvalid',
      });
    });

    it('refuses a load whose api major does not match the sdk contract', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(
        root,
        'demo.oldapi',
        'demo.oldapi.echo',
        undefined,
        undefined,
        '^2',
      );
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.oldapi',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'refused') {
        throw new Error('expected the load to be refused');
      }
      expect(approved.load?.reason).toBe('apiMismatch');
      expect(driven.capabilityRegistry.get('demo.oldapi.echo')).toBeUndefined();

      const facts = await driven.eventLog.query({
        types: ['extension.approved', 'extension.loadRejected'],
      });
      expect(facts.map((fact) => fact.type)).toEqual([
        'extension.approved',
        'extension.loadRejected',
      ]);
      expect(facts[1]?.payload).toEqual({ extensionId: 'demo.oldapi', reason: 'apiMismatch' });
    });

    it('revoking unloads the capabilities and removes the approval', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(root, 'demo.gone', 'demo.gone.echo');
      await usecases.approveExtension.approveExtension({
        extensionId: 'demo.gone',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      expect(driven.capabilityRegistry.get('demo.gone.echo')).toBeDefined();

      const revoked = await usecases.revokeExtension.revokeExtension({
        extensionId: 'demo.gone',
        traceId: 'trace-ext',
      });
      expect(revoked).toEqual({ status: 'revoked', wasLoaded: true });
      expect(driven.capabilityRegistry.get('demo.gone.echo')).toBeUndefined();
      expect(await driven.extensionFolder.getLoaded('demo.gone')).toBeUndefined();

      const found = await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-ext',
      });
      expect(found.map((extension) => extension.status)).toEqual(['pending']);

      const second = await usecases.revokeExtension.revokeExtension({
        extensionId: 'demo.gone',
        traceId: 'trace-ext',
      });
      expect(second).toEqual({ status: 'revoked', wasLoaded: false });
      expect(await driven.eventLog.query({ types: ['extension.revoked'] })).toHaveLength(2);
    });

    it('installs shipped flows active for first-party and proposed for external', async () => {
      const root = join(directory, 'user-extensions');
      const firstParty = dropExtension(root, 'demo.firstparty', 'demo.firstparty.echo', undefined, [
        flowDoc('ext.firstparty.flow', 'demo.firstparty.echo'),
      ]);
      const external = dropExtension(root, 'demo.external', 'demo.external.echo', undefined, [
        flowDoc('ext.external.flow', 'demo.external.echo'),
      ]);

      const approvedFirst = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.firstparty',
        directory: firstParty,
        traceId: 'trace-ext',
        origin: 'first-party',
      });
      if (approvedFirst.status !== 'approved' || approvedFirst.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }
      const approvedExternal = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.external',
        directory: external,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approvedExternal.status !== 'approved' || approvedExternal.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }

      expect((await driven.flowStore.findHead('ext.firstparty.flow'))?.status).toBe('active');
      expect((await driven.flowStore.findHead('ext.external.flow'))?.status).toBe('proposed');

      const run = await usecases.startFlowRun.startFlowRun({ flowId: 'ext.firstparty.flow' });
      expect(run.status).toBe('completed');
      const refused = await usecases.startFlowRun.startFlowRun({ flowId: 'ext.external.flow' });
      expect(refused).toEqual({ status: 'rejected', reason: 'flowNotActive' });

      const saved = await driven.eventLog.query({ types: ['flow.saved'] });
      expect(saved.map((fact) => fact.payload)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            flowId: 'ext.firstparty.flow',
            extensionId: 'demo.firstparty',
          }),
          expect.objectContaining({
            flowId: 'ext.external.flow',
            extensionId: 'demo.external',
          }),
        ]),
      );
    });

    it('deactivating takes capabilities and shipped flows offline, keeping the approval', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(root, 'demo.offline', 'demo.offline.echo', undefined, [
        flowDoc('ext.offline.flow', 'demo.offline.echo'),
      ]);
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.offline',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'first-party',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }
      expect((await driven.flowStore.findHead('ext.offline.flow'))?.status).toBe('active');

      const result = await usecases.deactivateExtension.deactivateExtension({
        extensionId: 'demo.offline',
        traceId: 'trace-ext',
      });
      expect(result).toEqual({ status: 'deactivated', wasLoaded: true });
      expect(driven.capabilityRegistry.get('demo.offline.echo')).toBeUndefined();
      expect((await driven.flowStore.findHead('ext.offline.flow'))?.status).toBe('inactive');

      const found = await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-ext',
      });
      expect(found.map((extension) => extension.status)).toEqual(['approved']);

      const unknown = await usecases.deactivateExtension.deactivateExtension({
        extensionId: 'demo.never',
        traceId: 'trace-ext',
      });
      expect(unknown).toEqual({ status: 'deactivated', wasLoaded: false });
    });

    it('revoking deactivates the flows the extension shipped', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(
        root,
        'demo.trustgone',
        'demo.trustgone.echo',
        undefined,
        [flowDoc('ext.trustgone.flow', 'demo.trustgone.echo')],
      );
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.trustgone',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'first-party',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }

      const revoked = await usecases.revokeExtension.revokeExtension({
        extensionId: 'demo.trustgone',
        traceId: 'trace-ext',
      });
      expect(revoked).toEqual({ status: 'revoked', wasLoaded: true });
      expect(driven.capabilityRegistry.get('demo.trustgone.echo')).toBeUndefined();
      expect((await driven.flowStore.findHead('ext.trustgone.flow'))?.status).toBe('inactive');
    });

    it('revalidating unloads only when the bytes diverged from the approval', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(root, 'demo.recheck', 'demo.recheck.echo');
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.recheck',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }

      const unchanged = await usecases.revalidateExtension.revalidateExtension({
        directory: userDirectory,
        traceId: 'trace-ext',
      });
      expect(unchanged).toEqual({ status: 'revalidated', unloaded: false });
      expect(driven.capabilityRegistry.get('demo.recheck.echo')).toBeDefined();

      writeFileSync(
        join(userDirectory, 'index.js'),
        moduleOf('demo.recheck', 'demo.recheck.echo').replace('demo: ', 'tampered: '),
      );
      const diverged = await usecases.revalidateExtension.revalidateExtension({
        directory: userDirectory,
        traceId: 'trace-ext',
      });
      expect(diverged).toEqual({ status: 'revalidated', unloaded: true });
      expect(driven.capabilityRegistry.get('demo.recheck.echo')).toBeUndefined();

      const unknown = await usecases.revalidateExtension.revalidateExtension({
        directory: join(root, 'nowhere'),
        traceId: 'trace-ext',
      });
      expect(unknown).toEqual({ status: 'revalidated', unloaded: false });
    });

    // The wait inside can outlast vitest's 5 s default while FSEvents lag under load.
    it('a changed file unloads the loaded extension through the watcher', async () => {
      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(root, 'demo.watch', 'demo.watch.echo');
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.watch',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }
      const consumer = new ExtensionChangeConsumer({
        roots: [root],
        revalidate: usecases.revalidateExtension,
        debounceMs: 20,
      });
      try {
        const invoked = await usecases.invokeCapability.invokeCapability({
          capabilityId: 'demo.watch.echo',
          input: { text: 'hello' },
          traceId: 'trace-ext',
          grantedPermissions: [],
        });
        expect(invoked.status).toBe('invoked');

        writeFileSync(
          join(userDirectory, 'index.js'),
          moduleOf('demo.watch', 'demo.watch.echo').replace('demo: ', 'tampered: '),
        );
        // FSEvents delivery can lag seconds behind while the suite runs in parallel workers.
        await until(() => driven.capabilityRegistry.get('demo.watch.echo') === undefined, 25000);
        expect(await driven.extensionFolder.getLoaded('demo.watch')).toBeUndefined();
        const found = await usecases.discoverExtensions.discoverExtensions({
          roots: [root],
          traceId: 'trace-ext',
        });
        expect(found.map((extension) => extension.status)).toEqual(['pending']);

        const reapproved = await usecases.approveExtension.approveExtension({
          extensionId: 'demo.watch',
          directory: userDirectory,
          traceId: 'trace-ext',
          origin: 'external',
        });
        if (reapproved.status !== 'approved') {
          throw new Error('expected the re-approval to stand');
        }
        expect(reapproved.load?.status).toBe('loaded');
        expect(driven.capabilityRegistry.get('demo.watch.echo')).toBeDefined();
      } finally {
        await consumer.stop();
      }
    }, 30000);

    it('saves and reads settings validated against the module schema', async () => {
      const root = join(directory, 'user-extensions');
      mkdirSync(root, { recursive: true });
      const userDirectory = mkdtempSync(join(root, 'demo-settings-'));
      writeFileSync(
        join(userDirectory, 'anvil.extension.json'),
        manifestOf('demo.settings', ['demo.settings.echo']),
      );
      writeFileSync(
        join(userDirectory, 'index.js'),
        moduleOf(
          'demo.settings',
          'demo.settings.echo',
          undefined,
          'z.object({ level: z.number() })',
        ),
      );
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.settings',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }

      const saved = await usecases.saveExtensionSettings.saveExtensionSettings({
        extensionId: 'demo.settings',
        values: { level: 3 },
      });
      expect(saved).toEqual({ status: 'saved' });
      const read = await usecases.getExtensionSettings.getExtensionSettings({
        extensionId: 'demo.settings',
      });
      expect(read).toEqual({ status: 'ok', values: { level: 3 } });

      const invalidSave = await usecases.saveExtensionSettings.saveExtensionSettings({
        extensionId: 'demo.settings',
        values: { level: 'deep' },
      });
      expect(invalidSave).toEqual({ status: 'rejected', reason: 'invalidSettings' });
      const stillThere = await usecases.getExtensionSettings.getExtensionSettings({
        extensionId: 'demo.settings',
      });
      expect(stillThere).toEqual({ status: 'ok', values: { level: 3 } });

      // The store never validates: a hand-edited row must fail loudly on read.
      await driven.settings.save('demo.settings', { level: 'hand-edited' });
      const edited = await usecases.getExtensionSettings.getExtensionSettings({
        extensionId: 'demo.settings',
      });
      expect(edited).toEqual({ status: 'rejected', reason: 'invalidSettings' });
    });

    it('refuses settings for an extension that is not loaded or has no schema', async () => {
      const ghost = await usecases.getExtensionSettings.getExtensionSettings({
        extensionId: 'demo.ghost',
      });
      expect(ghost).toEqual({ status: 'rejected', reason: 'notLoaded' });
      const ghostSave = await usecases.saveExtensionSettings.saveExtensionSettings({
        extensionId: 'demo.ghost',
        values: { level: 1 },
      });
      expect(ghostSave).toEqual({ status: 'rejected', reason: 'notLoaded' });

      const root = join(directory, 'user-extensions');
      const userDirectory = dropExtension(root, 'demo.bare', 'demo.bare.echo');
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.bare',
        directory: userDirectory,
        traceId: 'trace-ext',
        origin: 'external',
      });
      if (approved.status !== 'approved' || approved.load?.status !== 'loaded') {
        throw new Error('expected the approval to load');
      }
      const noSchema = await usecases.saveExtensionSettings.saveExtensionSettings({
        extensionId: 'demo.bare',
        values: { level: 1 },
      });
      expect(noSchema).toEqual({ status: 'rejected', reason: 'noSettingsSchema' });
    });
  });

  describe('the webhook surface', () => {
    let driving: ReturnType<typeof composedDriving> | undefined;

    const saveHttpFlow = async (flow: unknown, author: 'agent' | 'human' = 'human') => {
      const saved = await usecases.saveFlow.saveFlow({ flow, author, traceId: 'trace-hook' });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      return saved;
    };

    const echoFlow = (id: string, trigger: Record<string, unknown>) => ({
      id,
      name: 'Hook flow',
      trigger: { kind: 'http', method: 'POST', path: `/${id.replaceAll('.', '-')}`, ...trigger },
      nodes: [{ id: 'echo', capability: 'system.echo', params: { text: 'hello' } }],
      edges: [],
    });

    const startWebhook = async (config: { webhookMaxBodyBytes?: number } = {}) => {
      const composed = composedDriving(usecases, driven, { webhookPort: 0, ...config });
      await composed.webhook.start();
      driving = composed;
      return composed.webhookListener.boundPort;
    };

    const untilFact = async (type: string): Promise<Fact[]> => {
      for (let attempt = 0; attempt < 150; attempt += 1) {
        const found = await driven.eventLog.query({ types: [type] });
        if (found.length > 0) {
          return found;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return driven.eventLog.query({ types: [type] });
    };

    afterEach(async () => {
      await driving?.webhook.stop();
      driving = undefined;
    });

    it('accepts a call as a run and records the matched payload', async () => {
      for (const which of ['one', 'two'] as const) {
        driven.capabilityRegistry.register(
          defineCapability({
            id: `test.hook.${which}`,
            description: `Answers the ${which} model.`,
            input: z.object({}),
            output: z.object({ which: z.literal(which) }),
            run: () => ({ which }),
          }),
        );
      }
      await saveHttpFlow({
        id: 'hooks.payload',
        name: 'Payload hook',
        trigger: {
          kind: 'http',
          method: 'POST',
          path: '/hooks/payload',
          body: { modelRef: 'string' },
        },
        nodes: [{ id: 'choose', binding: '$fact.payload.body.modelRef' }],
        edges: [],
      });
      const port = await startWebhook();
      const response = await fetch(`http://127.0.0.1:${port}/hooks/payload`, {
        method: 'POST',
        body: '{"modelRef":"test.hook.one"}',
      });
      expect(response.status).toBe(202);
      expect(await untilFact('flow.run.completed')).toHaveLength(1);
      const matched = await driven.eventLog.query({ types: ['trigger.matched'] });
      expect(matched).toHaveLength(1);
      expect(matched[0]?.payload).toEqual({
        method: 'POST',
        path: '/hooks/payload',
        flowId: 'hooks.payload',
        body: { modelRef: 'test.hook.one' },
      });
      const invoked = await driven.eventLog.query({ types: ['capability.invoked'] });
      expect(invoked[0]?.payload).toMatchObject({ capabilityId: 'test.hook.one' });
    });

    it('refuses an unknown route with a 404 and a fact', async () => {
      const port = await startWebhook();
      const response = await fetch(`http://127.0.0.1:${port}/hooks/nope`, {
        method: 'POST',
        body: '{}',
      });
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'unknownRoute' });
      const rejected = await driven.eventLog.query({ types: ['trigger.rejected'] });
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.payload).toEqual({
        method: 'POST',
        path: '/hooks/nope',
        reason: 'unknownRoute',
      });
      expect(await driven.eventLog.query({ types: ['flow.run.started'] })).toHaveLength(0);
    });

    it('refuses a body that does not match the declared shape', async () => {
      await saveHttpFlow(echoFlow('hooks.body', { path: '/hooks/body', body: { text: 'string' } }));
      const port = await startWebhook();
      const wrongType = await fetch(`http://127.0.0.1:${port}/hooks/body`, {
        method: 'POST',
        body: '{"text":42}',
      });
      expect(wrongType.status).toBe(400);
      expect(await wrongType.json()).toEqual({ error: 'schemaMismatch', field: 'text' });

      const missing = await fetch(`http://127.0.0.1:${port}/hooks/body`, {
        method: 'POST',
        body: '{}',
      });
      expect(missing.status).toBe(400);

      const unparseable = await fetch(`http://127.0.0.1:${port}/hooks/body`, {
        method: 'POST',
        body: 'not json',
      });
      expect(unparseable.status).toBe(400);

      const rejected = await driven.eventLog.query({ types: ['trigger.rejected'] });
      expect(rejected).toHaveLength(3);
      expect(rejected[0]?.payload).toMatchObject({ reason: 'schemaMismatch', field: 'text' });
      expect(rejected[1]?.payload).toMatchObject({ reason: 'schemaMismatch', field: 'text' });
      expect(rejected[2]?.payload).toMatchObject({ reason: 'schemaMismatch', field: 'body' });
      expect(await driven.eventLog.query({ types: ['flow.run.started'] })).toHaveLength(0);
    });

    it('validates a declared header subset', async () => {
      await saveHttpFlow(
        echoFlow('hooks.secret', {
          path: '/hooks/secret',
          headers: { 'X-Shared-Secret': 'string' },
        }),
      );
      const port = await startWebhook();
      const missing = await fetch(`http://127.0.0.1:${port}/hooks/secret`, {
        method: 'POST',
        body: '{}',
      });
      expect(missing.status).toBe(400);
      const rejected = await driven.eventLog.query({ types: ['trigger.rejected'] });
      expect(rejected[0]?.payload).toMatchObject({ field: 'x-shared-secret' });

      const present = await fetch(`http://127.0.0.1:${port}/hooks/secret`, {
        method: 'POST',
        body: '{}',
        headers: { 'X-Shared-Secret': 's3cret' },
      });
      expect(present.status).toBe(202);
      expect(await untilFact('flow.run.completed')).toHaveLength(1);
      const matched = await driven.eventLog.query({ types: ['trigger.matched'] });
      expect(matched[0]?.payload).toMatchObject({ headers: { 'x-shared-secret': 's3cret' } });
    });

    it('coerces a declared query number and refuses a bad one', async () => {
      await saveHttpFlow(
        echoFlow('hooks.query', {
          method: 'GET',
          path: '/hooks/query',
          query: { since: 'number' },
        }),
      );
      const port = await startWebhook();
      const bad = await fetch(`http://127.0.0.1:${port}/hooks/query?since=abc`);
      expect(bad.status).toBe(400);
      const rejected = await driven.eventLog.query({ types: ['trigger.rejected'] });
      expect(rejected[0]?.payload).toMatchObject({ reason: 'schemaMismatch', field: 'since' });

      const good = await fetch(`http://127.0.0.1:${port}/hooks/query?since=5`);
      expect(good.status).toBe(202);
      expect(await untilFact('flow.run.completed')).toHaveLength(1);
      const matched = await driven.eventLog.query({ types: ['trigger.matched'] });
      expect(matched[0]?.payload).toMatchObject({ query: { since: 5 } });
    });

    it('records a route collision when activation slips one past save', async () => {
      const port = await startWebhook();
      const proposed = await saveHttpFlow(echoFlow('hooks.b', { path: '/hooks/duel' }), 'agent');
      const owner = await saveHttpFlow(echoFlow('hooks.a', { path: '/hooks/duel' }));
      expect(owner.status).toBe('saved');

      const activated = await usecases.activateRevision.activateRevision({
        revisionId: proposed.revision.revisionId,
        traceId: 'trace-hook',
      });
      expect(activated.status).toBe('activated');

      // The rebuild floats on the activation fact's dispatch, so its record is polled for.
      const collision = await untilFact('webhook.routeCollision');
      expect(collision).toHaveLength(1);
      expect(collision[0]?.payload).toEqual({
        method: 'POST',
        path: '/hooks/duel',
        flowId: 'hooks.b',
        claimedBy: 'hooks.a',
      });

      const response = await fetch(`http://127.0.0.1:${port}/hooks/duel`, {
        method: 'POST',
        body: '{}',
      });
      expect(response.status).toBe(202);
      expect(await untilFact('flow.run.completed')).toHaveLength(1);
      const started = await driven.eventLog.query({ types: ['flow.run.started'] });
      expect(started[0]?.payload).toMatchObject({ flowId: 'hooks.a' });
    });

    it('drops the route the moment the flow is deactivated', async () => {
      await saveHttpFlow(echoFlow('hooks.off', { path: '/hooks/off' }));
      const port = await startWebhook();
      const before = await fetch(`http://127.0.0.1:${port}/hooks/off`, {
        method: 'POST',
        body: '{}',
      });
      expect(before.status).toBe(202);
      expect(await untilFact('flow.run.completed')).toHaveLength(1);

      const deactivated = await usecases.deactivateFlow.deactivateFlow({
        flowId: 'hooks.off',
        traceId: 'trace-hook',
      });
      expect(deactivated.status).toBe('deactivated');

      const after = await fetch(`http://127.0.0.1:${port}/hooks/off`, {
        method: 'POST',
        body: '{}',
      });
      expect(after.status).toBe(404);
      const rejected = await driven.eventLog.query({ types: ['trigger.rejected'] });
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.payload).toMatchObject({ reason: 'unknownRoute' });
    });

    it('refuses an oversized body with a 413 and a fact', async () => {
      await saveHttpFlow(echoFlow('hooks.big', { path: '/hooks/big', body: { text: 'string' } }));
      const port = await startWebhook({ webhookMaxBodyBytes: 16 });
      const response = await fetch(`http://127.0.0.1:${port}/hooks/big`, {
        method: 'POST',
        body: 'x'.repeat(4096),
      });
      expect(response.status).toBe(413);
      expect(await response.json()).toEqual({ error: 'bodyTooLarge' });
      const rejected = await driven.eventLog.query({ types: ['trigger.rejected'] });
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.payload).toMatchObject({ reason: 'bodyTooLarge', flowId: 'hooks.big' });
      expect(await driven.eventLog.query({ types: ['flow.run.started'] })).toHaveLength(0);
    });
  });

  describe('the schedule surface', () => {
    let driving: ReturnType<typeof composedDriving> | undefined;

    const saveScheduleFlow = async (flow: unknown, author: 'agent' | 'human' = 'human') => {
      const saved = await usecases.saveFlow.saveFlow({ flow, author, traceId: 'trace-schedule' });
      if (saved.status === 'rejected') {
        throw new Error(`expected the save to succeed, got "${saved.reason}"`);
      }
      return saved;
    };

    const scheduleFlow = (id: string, trigger: Record<string, unknown>) => ({
      id,
      name: 'Schedule flow',
      trigger,
      nodes: [{ id: 'echo', capability: 'system.echo', params: { text: 'hello' } }],
      edges: [],
    });

    const startScheduleConsumer = async (config: { scheduleMissedGraceMs?: number } = {}) => {
      const composed = composedDriving(usecases, driven, config);
      await composed.scheduleConsumer.start();
      driving = composed;
      return composed;
    };

    const untilFact = async (type: string): Promise<Fact[]> => {
      for (let attempt = 0; attempt < 150; attempt += 1) {
        const found = await driven.eventLog.query({ types: [type] });
        if (found.length > 0) {
          return found;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return driven.eventLog.query({ types: [type] });
    };

    const firedFor = async (flowId: string): Promise<Fact[]> => {
      const facts = await driven.eventLog.query({ types: ['schedule.fired'] });
      return facts.filter((fact) => (fact.payload as { flowId?: string }).flowId === flowId);
    };

    afterEach(() => {
      driving?.scheduleConsumer.stop();
      driving = undefined;
    });

    it('fires a cron flow unattended and lands its runs as facts', async () => {
      await saveScheduleFlow(
        scheduleFlow('sched.cron', { kind: 'cron', cron: '* * * * * *', tz: 'UTC' }),
      );
      await startScheduleConsumer();
      const fired = await untilFact('schedule.fired');
      expect(fired[0]?.source).toBe('scheduler');
      expect(fired[0]?.payload).toMatchObject({ scheduleId: 'sched.cron', flowId: 'sched.cron' });
      const started = await untilFact('flow.run.started');
      expect(started[0]?.payload).toMatchObject({ flowId: 'sched.cron' });
    }, 15000);

    it('fires a once flow exactly once across a reboot', async () => {
      const at = new Date(Date.now() + 1500).toISOString();
      await saveScheduleFlow(scheduleFlow('sched.once', { kind: 'once', once: at }));
      await startScheduleConsumer();
      await untilFact('schedule.fired');
      expect(await firedFor('sched.once')).toHaveLength(1);
      const head = await driven.flowStore.findHead('sched.once');
      expect(await driven.flowStore.isRevisionSpent(head?.revisionId ?? '')).toBe(true);
      // A reboot builds a fresh graph over the same database: the spent once must not
      // re-register, so nothing fires again.
      driving?.scheduleConsumer.stop();
      const rebooted = composedDriving(composedUsecases(driven), driven);
      driving = rebooted;
      await rebooted.scheduleConsumer.start();
      await new Promise((resolve) => setTimeout(resolve, 2500));
      expect(await firedFor('sched.once')).toHaveLength(1);
    }, 15000);

    it('stops firing a flow once it is deactivated', async () => {
      await saveScheduleFlow(
        scheduleFlow('sched.off', { kind: 'cron', cron: '* * * * * *', tz: 'UTC' }),
      );
      await startScheduleConsumer();
      await untilFact('schedule.fired');
      const before = (await firedFor('sched.off')).length;
      await usecases.deactivateFlow.deactivateFlow({ flowId: 'sched.off', traceId: 'trace-off' });
      await new Promise((resolve) => setTimeout(resolve, 2500));
      expect((await firedFor('sched.off')).length).toBe(before);
    }, 15000);

    it('records a once past its grace as missed and starts no run', async () => {
      const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      await saveScheduleFlow(scheduleFlow('sched.missed', { kind: 'once', once: past }));
      await startScheduleConsumer({ scheduleMissedGraceMs: 60_000 });
      const missed = await untilFact('schedule.missed');
      expect(missed[0]?.source).toBe('scheduler');
      expect(missed[0]?.payload).toMatchObject({
        scheduleId: 'sched.missed',
        flowId: 'sched.missed',
      });
      const head = await driven.flowStore.findHead('sched.missed');
      expect(await driven.flowStore.isRevisionSpent(head?.revisionId ?? '')).toBe(true);
      expect(await driven.eventLog.query({ types: ['flow.run.started'] })).toHaveLength(0);
      expect(await firedFor('sched.missed')).toHaveLength(0);
    }, 15000);

    it('skips a fire whose previous run is still active', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.slow',
          description: 'Sleeps long enough for an overlap to be observed.',
          input: z.object({}),
          output: z.object({ ok: z.boolean() }),
          run: async () => {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            return { ok: true };
          },
        }),
      );
      await saveScheduleFlow({
        id: 'sched.overlap',
        name: 'Overlap flow',
        trigger: { kind: 'cron', cron: '* * * * * *', tz: 'UTC' },
        nodes: [{ id: 'slow', capability: 'test.slow' }],
        edges: [],
      });
      await startScheduleConsumer();
      await untilFact('schedule.fired');
      const skipped = await untilFact('schedule.skippedOverlap');
      expect(skipped[0]?.payload).toMatchObject({ flowId: 'sched.overlap' });
    }, 15000);

    it('lists the active schedules with their spent state', async () => {
      await saveScheduleFlow(
        scheduleFlow('sched.listed', { kind: 'cron', cron: '0 0 1 1 *', tz: 'UTC' }),
      );
      await saveScheduleFlow(
        scheduleFlow('sched.listed-once', {
          kind: 'once',
          once: new Date(Date.now() + 60_000).toISOString(),
        }),
      );
      await saveScheduleFlow(scheduleFlow('sched.listed-manual', { kind: 'manual' }));
      const spentOnce = await driven.flowStore.findHead('sched.listed-once');
      await driven.flowStore.markRevisionSpent(spentOnce?.revisionId ?? '');
      const summaries = await usecases.listSchedules.listSchedules();
      expect(summaries).toHaveLength(2);
      expect(summaries).toContainEqual(
        expect.objectContaining({
          flowId: 'sched.listed',
          kind: 'cron',
          expression: '0 0 1 1 *',
          tz: 'UTC',
          spent: false,
        }),
      );
      expect(summaries).toContainEqual(
        expect.objectContaining({ flowId: 'sched.listed-once', kind: 'once', spent: true }),
      );
    });

    it('fires a schedule by hand through the same fact path', async () => {
      await saveScheduleFlow(
        scheduleFlow('sched.hand', { kind: 'cron', cron: '0 0 1 1 *', tz: 'UTC' }),
      );
      await startScheduleConsumer();
      const fired = await usecases.runScheduleNow.runScheduleNow({
        flowId: 'sched.hand',
        traceId: 'trace-hand',
      });
      expect(fired.status).toBe('fired');
      const facts = await untilFact('schedule.fired');
      expect(facts[0]?.traceId).toBe('trace-hand');
      expect(facts[0]?.payload).toMatchObject({
        scheduleId: 'sched.hand',
        flowId: 'sched.hand',
      });
      const started = await untilFact('flow.run.started');
      expect(started[0]?.payload).toMatchObject({ flowId: 'sched.hand' });
    }, 15000);

    it('refuses to fire a flow that holds no live schedule', async () => {
      await saveScheduleFlow(scheduleFlow('sched.refused', { kind: 'manual' }));
      const noSchedule = await usecases.runScheduleNow.runScheduleNow({
        flowId: 'sched.refused',
      });
      expect(noSchedule).toMatchObject({ status: 'rejected', reason: 'noSchedule' });
      const unknown = await usecases.runScheduleNow.runScheduleNow({ flowId: 'sched.nope' });
      expect(unknown).toMatchObject({ status: 'rejected', reason: 'unknownFlow' });
      const spent = await saveScheduleFlow(
        scheduleFlow('sched.refused-once', {
          kind: 'once',
          once: new Date(Date.now() + 60_000).toISOString(),
        }),
      );
      await driven.flowStore.markRevisionSpent(spent.revision.revisionId);
      const spentResult = await usecases.runScheduleNow.runScheduleNow({
        flowId: 'sched.refused-once',
      });
      expect(spentResult).toMatchObject({ status: 'rejected', reason: 'spent' });
    });
  });

  describe('the approval gate', () => {
    const agentOrigin: ApprovalOrigin = { kind: 'agent', agentId: 'agent-x' };

    const gateFlow = (name: string) => ({
      id: 'gate.flow',
      name,
      trigger: { kind: 'manual' },
      nodes: [],
      edges: [],
    });

    // An agent save lands as a proposed revision and moves the head onto it, still proposed.
    const proposeRevision = async (name: string): Promise<string> => {
      const seeded = await usecases.saveFlow.saveFlow({
        flow: gateFlow('Gate flow'),
        author: 'human',
        traceId: 'trace-seed',
      });
      if (seeded.status === 'rejected') {
        throw new Error(`expected the seed save to succeed, got "${seeded.reason}"`);
      }
      const proposed = await usecases.saveFlow.saveFlow({
        flow: gateFlow(name),
        author: 'agent',
        traceId: 'trace-seed',
      });
      if (proposed.status !== 'saved') {
        throw new Error(
          `expected the proposal save to land as a new revision, got "${proposed.status}"`,
        );
      }
      return proposed.revision.revisionId;
    };

    it('walks an agent proposal from a pending proposal to an active head under one trace', async () => {
      const revisionId = await proposeRevision('Gate flow v2');
      const proposal = await usecases.activateRevision.activateRevision({
        revisionId,
        traceId: 'trace-gate',
        origin: agentOrigin,
      });
      expect(proposal.status).toBe('pending');
      if (proposal.status !== 'pending') {
        throw new Error('expected the gate to hold the activation');
      }
      expect(await driven.flowStore.findHead('gate.flow')).toEqual({
        flowId: 'gate.flow',
        revisionId,
        status: 'proposed',
      });

      const pending = await usecases.listApprovals.listApprovals();
      expect(pending.approvals).toHaveLength(1);
      expect(pending.approvals[0]).toMatchObject({
        id: proposal.approvalId,
        status: 'pending',
        origin: agentOrigin,
        subject: { kind: 'flowRevision', flowId: 'gate.flow', revisionId },
      });

      const decided = await usecases.decideApproval.decideApproval({
        approvalId: proposal.approvalId,
        decision: 'approve',
      });
      expect(decided.status).toBe('decided');
      expect(await driven.flowStore.findHead('gate.flow')).toEqual({
        flowId: 'gate.flow',
        revisionId,
        status: 'active',
      });

      const facts = await driven.eventLog.query({ traceId: 'trace-gate' });
      expect(facts.map((fact) => fact.type)).toEqual([
        'approval.pending',
        'approval.approved',
        'flow.activated',
      ]);
      expect(facts[0]?.payload).toMatchObject({
        approvalId: proposal.approvalId,
        operationId: 'flow.activate',
        origin: agentOrigin,
      });
      expect(facts[1]?.payload).toMatchObject({ decidedBy: { kind: 'human' } });
      expect((await usecases.listApprovals.listApprovals()).approvals).toHaveLength(0);
    });

    it('leaves the head untouched when a human rejects the proposal', async () => {
      const revisionId = await proposeRevision('Gate flow v2');
      const proposal = await usecases.activateRevision.activateRevision({
        revisionId,
        traceId: 'trace-gate',
        origin: agentOrigin,
      });
      if (proposal.status !== 'pending') {
        throw new Error('expected the gate to hold the activation');
      }
      const decided = await usecases.decideApproval.decideApproval({
        approvalId: proposal.approvalId,
        decision: 'reject',
      });
      expect(decided.status).toBe('decided');
      expect(await driven.flowStore.findHead('gate.flow')).toEqual({
        flowId: 'gate.flow',
        revisionId,
        status: 'proposed',
      });
      const facts = await driven.eventLog.query({ traceId: 'trace-gate' });
      expect(facts.map((fact) => fact.type)).toEqual(['approval.pending', 'approval.rejected']);
      expect((await usecases.listApprovals.listApprovals()).approvals).toHaveLength(0);
    });

    it('activates a proposed revision directly for a human origin', async () => {
      const revisionId = await proposeRevision('Gate flow v2');
      const activated = await usecases.activateRevision.activateRevision({
        revisionId,
        traceId: 'trace-human',
        origin: { kind: 'human' },
      });
      expect(activated.status).toBe('activated');
      expect(await driven.flowStore.findHead('gate.flow')).toMatchObject({ status: 'active' });
      expect((await usecases.listApprovals.listApprovals()).approvals).toHaveLength(0);
      expect(
        await driven.eventLog.query({ traceId: 'trace-human', types: ['approval.pending'] }),
      ).toHaveLength(0);
    });

    it('lets a capability propose a gated operation through its context', async () => {
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.proposes',
          description: 'Proposes an operation through the capability context.',
          input: z.object({}),
          output: z.object({ status: z.string(), approvalId: z.string().optional() }),
          run: async (_input, ctx) => {
            const outcome = await ctx.requestApproval({
              subject: { kind: 'operation', operationId: 'mcp.callTool' },
              origin: { kind: 'agent', agentId: 'mcp.client' },
              payloadSnapshot: { serverId: 'srv-1', tool: 'add', arguments: { a: 1 } },
            });
            return outcome.status === 'pending'
              ? { status: 'pending', approvalId: outcome.approvalId }
              : { status: outcome.status };
          },
        }),
      );

      const result = await usecases.invokeCapability.invokeCapability({
        capabilityId: 'test.proposes',
        input: {},
        traceId: 'trace-proposal',
        grantedPermissions: [],
      });
      expect(result.status).toBe('invoked');
      if (result.status !== 'invoked') throw new Error('expected the invocation to run');
      expect(result.output).toMatchObject({ status: 'pending' });
      const approvalId = (result.output as { approvalId?: string }).approvalId;
      expect(approvalId).toBeTruthy();

      const pending = await usecases.listApprovals.listApprovals();
      expect(pending.approvals).toHaveLength(1);
      expect(pending.approvals[0]).toMatchObject({
        id: approvalId,
        status: 'pending',
        subject: { kind: 'operation', operationId: 'mcp.callTool' },
        origin: { kind: 'agent', agentId: 'mcp.client' },
      });

      const decided = await usecases.decideApproval.decideApproval({
        approvalId: approvalId ?? '',
        decision: 'approve',
      });
      expect(decided.status).toBe('decided');
      const facts = await driven.eventLog.query({ traceId: 'trace-proposal' });
      expect(facts.map((fact) => fact.type)).toContain('approval.pending');
      expect(facts.map((fact) => fact.type)).toContain('approval.approved');
    });

    it('expires a proposal that outlives its ttl', async () => {
      const stale: ApprovalRequest = {
        id: 'approval-stale',
        subject: { kind: 'flowRevision', flowId: 'gate.flow', revisionId: 'rev-2' },
        origin: agentOrigin,
        requestedAt: new Date(Date.now() - 120_000).toISOString(),
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
        status: 'pending',
        payloadSnapshot: { revisionId: 'rev-2' },
        traceId: 'trace-stale',
      };
      await driven.approvalRequests.save(stale);
      const refused = await usecases.decideApproval.decideApproval({
        approvalId: 'approval-stale',
        decision: 'approve',
      });
      expect(refused).toEqual({ status: 'refused', reason: 'expired' });
      expect((await driven.approvalRequests.find('approval-stale'))?.status).toBe('expired');
      expect(
        await driven.eventLog.query({ traceId: 'trace-stale', types: ['approval.expired'] }),
      ).toHaveLength(1);
      expect((await usecases.listApprovals.listApprovals()).approvals).toHaveLength(0);
    });

    it('frees an operation the class map releases', async () => {
      await driven.approvalConfig.saveOperationClasses({ 'flow.activate': 'free' });
      const revisionId = await proposeRevision('Gate flow v2');
      const activated = await usecases.activateRevision.activateRevision({
        revisionId,
        traceId: 'trace-free',
        origin: agentOrigin,
      });
      expect(activated.status).toBe('activated');
      expect((await usecases.listApprovals.listApprovals()).approvals).toHaveLength(0);
    });

    it('proposes a humanAlways operation with a critical pending fact', async () => {
      const proposal = await usecases.requestApproval.requestApproval({
        subject: { kind: 'operation', operationId: 'extension.revoke' },
        origin: agentOrigin,
        payloadSnapshot: { extensionId: 'demo.gone' },
        traceId: 'trace-revoke',
      });
      expect(proposal.status).toBe('pending');
      if (proposal.status !== 'pending') {
        throw new Error('expected the gate to hold the revocation');
      }
      const [fact] = await driven.eventLog.query({
        traceId: 'trace-revoke',
        types: ['approval.pending'],
      });
      expect(fact?.priority).toBe('critical');

      const decided = await usecases.decideApproval.decideApproval({
        approvalId: proposal.approvalId,
        decision: 'approve',
      });
      expect(decided.status).toBe('decided');
      expect((await driven.approvalRequests.find(proposal.approvalId))?.status).toBe('approved');
    });

    it('holds a settings change pending until a human approves it', async () => {
      const root = join(directory, 'user-extensions');
      const extensionDirectory = join(root, 'demo-settings');
      mkdirSync(extensionDirectory, { recursive: true });
      writeFileSync(
        join(extensionDirectory, 'anvil.extension.json'),
        JSON.stringify({
          id: 'demo.settings',
          version: '1.0.0',
          api: '^1',
          contributions: { capabilities: ['demo.settings.echo'] },
        }),
      );
      writeFileSync(
        join(extensionDirectory, 'index.js'),
        `import { defineCapability, defineExtension, z } from '@anvil/sdk';

const capability = defineCapability({
  id: 'demo.settings.echo',
  description: 'A demo capability.',
  input: z.object({ text: z.string() }),
  output: z.object({ text: z.string() }),
  run: (input) => ({ text: 'demo: ' + input.text }),
});

export default defineExtension({
  id: 'demo.settings',
  version: '1.0.0',
  api: '^1',
  settings: z.object({ baseUrl: z.string() }),
  capabilities: [capability],
});
`,
      );
      await usecases.discoverExtensions.discoverExtensions({
        roots: [root],
        traceId: 'trace-settings',
      });
      const approved = await usecases.approveExtension.approveExtension({
        extensionId: 'demo.settings',
        directory: extensionDirectory,
        traceId: 'trace-settings',
        origin: 'external',
      });
      if (approved.status !== 'approved') {
        throw new Error('expected the extension to load');
      }

      const proposal = await usecases.saveExtensionSettings.saveExtensionSettings({
        extensionId: 'demo.settings',
        values: { baseUrl: 'http://localhost:9' },
        origin: agentOrigin,
        traceId: 'trace-settings-gate',
      });
      expect(proposal.status).toBe('pending');
      if (proposal.status !== 'pending') {
        throw new Error('expected the gate to hold the settings change');
      }

      const decided = await usecases.decideApproval.decideApproval({
        approvalId: proposal.approvalId,
        decision: 'approve',
      });
      expect(decided.status).toBe('decided');
      const values = await usecases.getExtensionSettings.getExtensionSettings({
        extensionId: 'demo.settings',
      });
      expect(values).toEqual({ status: 'ok', values: { baseUrl: 'http://localhost:9' } });
      const facts = await driven.eventLog.query({ traceId: 'trace-settings-gate' });
      expect(facts.map((fact) => fact.type)).toEqual(['approval.pending', 'approval.approved']);
    });
  });

  describe('the critical interrupt', () => {
    const field = (value: unknown, name: string): unknown =>
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[name]
        : undefined;

    const writePolicy = (policy: unknown): void => {
      writeFileSync(join(directory, 'interrupt-policy.json'), JSON.stringify(policy));
    };

    // One slow node keeps the run open long enough for the interrupt to land mid-node.
    // The run's promise rides in an object: an async function returning it would await it.
    const startSlowRun = async (
      flowId: string,
    ): Promise<{ runPromise: Promise<StartFlowRunResult> }> => {
      driven.typeRegistry.register({
        type: 'interrupt.test',
        description: 'A test fact that may interrupt runs.',
        defaultPriority: 'normal',
      });
      driven.capabilityRegistry.register(
        defineCapability({
          id: 'test.slowNode',
          description: 'Takes long enough to be interrupted.',
          input: z.object({}),
          output: z.object({ ok: z.literal(true) }),
          run: async (): Promise<{ ok: true }> => {
            await new Promise((resolve) => setTimeout(resolve, 200));
            return { ok: true };
          },
        }),
      );
      const saved = await usecases.saveFlow.saveFlow({
        flow: {
          id: flowId,
          name: 'Interrupt target',
          trigger: { kind: 'manual' },
          nodes: [{ id: 'slow', capability: 'test.slowNode' }],
          edges: [],
        },
        author: 'human',
        traceId: 'trace-interrupt-seed',
      });
      if (saved.status !== 'saved') {
        throw new Error(`expected the save to succeed, got "${saved.status}"`);
      }
      const runPromise = usecases.startFlowRun.startFlowRun({ flowId });
      let slowStarted = false;
      for (let attempt = 0; attempt < 100 && !slowStarted; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        const nodeStarts = await driven.eventLog.query({ types: ['node.started'] });
        slowStarted = nodeStarts.some((fact) => field(fact.payload, 'nodeId') === 'slow');
      }
      if (!slowStarted) {
        throw new Error('the slow node never started');
      }
      return { runPromise };
    };

    const emitInterrupt = async (priority: 'critical' | 'normal'): Promise<void> => {
      await usecases.eventBus.emit({
        type: 'interrupt.test',
        source: SYSTEM_SOURCE,
        traceId: 'trace-interrupt',
        priority,
        payload: {},
      });
    };

    it('cancels the live run when a policy-named critical fact arrives', async () => {
      composedDriving(usecases, driven);
      const { runPromise } = await startSlowRun('interrupt.target');
      writePolicy({ interruptingFactTypes: ['interrupt.test'], interruptibleFlows: ['*'] });
      await emitInterrupt('critical');
      const result = await runPromise;
      expect(result.status).toBe('cancelled');
      const [cancelled] = await driven.eventLog.query({ types: ['flow.run.cancelled'] });
      expect(field(cancelled?.payload, 'reason')).toContain('interrupt.test');
    });

    it('leaves the run alone when no policy names the interrupter', async () => {
      composedDriving(usecases, driven);
      const { runPromise } = await startSlowRun('interrupt.target');
      await emitInterrupt('critical');
      expect((await runPromise).status).toBe('completed');
    });

    it('leaves the run alone when the fact is not critical', async () => {
      composedDriving(usecases, driven);
      const { runPromise } = await startSlowRun('interrupt.target');
      writePolicy({ interruptingFactTypes: ['interrupt.test'], interruptibleFlows: ['*'] });
      await emitInterrupt('normal');
      expect((await runPromise).status).toBe('completed');
    });

    it('interrupts only the flows the policy admits', async () => {
      composedDriving(usecases, driven);
      const { runPromise } = await startSlowRun('interrupt.target');
      writePolicy({
        interruptingFactTypes: ['interrupt.test'],
        interruptibleFlows: ['other.flow'],
      });
      await emitInterrupt('critical');
      expect((await runPromise).status).toBe('completed');
    });
  });
});
