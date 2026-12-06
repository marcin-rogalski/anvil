import { describe, expect, it } from 'vitest';
import type { BusMessage } from '../../domain/BusMessage';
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

function callOf(calls: RecordEventInput[], type: string): RecordEventInput | undefined {
  return calls.find((call) => call.type === type);
}

function meta(traceId = 'trace-1') {
  return { traceId, kind: 'reply', openedBy: 'provider.chat' };
}

function setup(bufferCap?: number) {
  const recordEvent = new FakeRecordEvent();
  const bus = new EventBus(recordEvent);
  const registry = new StreamRegistry(bus, bufferCap);
  return { recordEvent, bus, registry };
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
    it('aborts the producer signal and records aborted with the buffered partial', async () => {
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

    it('throws for a stream that was never opened', () => {
      const { registry } = setup();
      expect(() => registry.cancelStream('missing', 'x')).toThrow(/not open/);
    });

    it('exposes no signal for an unknown stream', () => {
      const { registry } = setup();
      expect(registry.abortSignalFor('missing')).toBeUndefined();
    });
  });
});
