import { describe, expect, it, vi } from 'vitest';
import type { Fact } from '../../domain/Fact';
import type { BusMessage, SignalMessage } from '../../domain/BusMessage';
import type {
  RecordEventInput,
  RecordEventPort,
  RecordEventResult,
} from '../ports/usecases/RecordEventPort';
import { EventBus } from './EventBus';

class FakeRecordEvent implements RecordEventPort {
  readonly calls: RecordEventInput[] = [];
  readonly failFor = new Set<string>();
  #seq = 0;

  async recordEvent(input: RecordEventInput): Promise<RecordEventResult> {
    this.calls.push(input);
    if (this.failFor.has(input.type)) {
      throw new Error('the log is down');
    }
    this.#seq += 1;
    if (input.type === 'will-be-rejected') {
      return {
        status: 'rejected',
        reason: 'unknownType',
        rejection: this.#fact('log.typeRejected', input.source, input.traceId, {
          attemptedType: input.type,
        }),
      };
    }
    return {
      status: 'recorded',
      fact: this.#fact(input.type, input.source, input.traceId, input.payload),
    };
  }

  #fact(type: string, source: string, traceId: string, payload: unknown): Fact {
    return {
      id: `fact-${this.#seq}`,
      seq: this.#seq,
      time: '2026-12-06T00:00:00.000Z',
      type,
      source,
      traceId,
      payload,
    };
  }
}

function emitInput(
  type: string,
  traceId = 'trace-1',
  source = 'test',
  payload: unknown = {},
): RecordEventInput {
  return { type, source, traceId, payload };
}

function factOf(message: BusMessage | undefined): Fact {
  if (!message) {
    throw new Error('expected a delivered message');
  }
  if (!('fact' in message)) {
    throw new Error('expected a fact message');
  }
  return message.fact;
}

function signalOf(message: BusMessage | undefined): SignalMessage {
  if (!message) {
    throw new Error('expected a delivered message');
  }
  if (!('topic' in message)) {
    throw new Error('expected a signal message');
  }
  return message;
}

function callOf(calls: RecordEventInput[], type: string): RecordEventInput | undefined {
  return calls.find((call) => call.type === type);
}

describe('EventBus', () => {
  describe('emit', () => {
    it('delivers a recorded fact to a matching subscriber in the same call', async () => {
      const bus = new EventBus(new FakeRecordEvent());
      const received: BusMessage[] = [];
      bus.subscribe({}, (message) => {
        received.push(message);
      });

      const result = await bus.emit(emitInput('sensor.temp'));

      expect(result.status).toBe('recorded');
      expect(received).toHaveLength(1);
      expect(factOf(received[0]).type).toBe('sensor.temp');
    });

    it('dispatches the rejection fact when recording is refused', async () => {
      const bus = new EventBus(new FakeRecordEvent());
      const received: BusMessage[] = [];
      bus.subscribe({}, (message) => {
        received.push(message);
      });

      const result = await bus.emit(emitInput('will-be-rejected'));

      expect(result.status).toBe('rejected');
      expect(received).toHaveLength(1);
      expect(factOf(received[0]).type).toBe('log.typeRejected');
    });

    it('stops delivering after unsubscribe', async () => {
      const bus = new EventBus(new FakeRecordEvent());
      const received: BusMessage[] = [];
      const unsubscribe = bus.subscribe({}, (message) => {
        received.push(message);
      });

      await bus.emit(emitInput('first'));
      unsubscribe();
      await bus.emit(emitInput('second'));

      expect(received).toHaveLength(1);
      expect(factOf(received[0]).type).toBe('first');
    });
  });

  describe('broadcast', () => {
    it('delivers a signal to a topic subscriber without writing to the log', () => {
      const recordEvent = new FakeRecordEvent();
      const bus = new EventBus(recordEvent);
      const received: BusMessage[] = [];
      bus.subscribe({ topic: 'stream:abc' }, (message) => {
        received.push(message);
      });

      bus.broadcast({ topic: 'stream:abc', payload: { chunk: 'hi' } });

      expect(received).toHaveLength(1);
      expect(signalOf(received[0]).topic).toBe('stream:abc');
      expect(recordEvent.calls).toHaveLength(0);
    });

    it('does not deliver a signal to a fact type filter', () => {
      const bus = new EventBus(new FakeRecordEvent());
      const received: BusMessage[] = [];
      bus.subscribe({ types: ['sensor.*'] }, (message) => {
        received.push(message);
      });

      bus.broadcast({ topic: 'stream:abc', payload: {} });

      expect(received).toHaveLength(0);
    });
  });

  describe('filters', () => {
    it('matches type prefix globs', async () => {
      const bus = new EventBus(new FakeRecordEvent());
      const received: BusMessage[] = [];
      bus.subscribe({ types: ['sensor.*'] }, (message) => {
        received.push(message);
      });

      await bus.emit(emitInput('sensor.temp'));
      await bus.emit(emitInput('sensor.humidity'));
      await bus.emit(emitInput('log.entry'));

      expect(received).toHaveLength(2);
    });

    it('matches sources and traceId independently', async () => {
      const bus = new EventBus(new FakeRecordEvent());
      const bySource: BusMessage[] = [];
      const byTrace: BusMessage[] = [];
      bus.subscribe({ sources: ['ha-bridge'] }, (message) => {
        bySource.push(message);
      });
      bus.subscribe({ traceId: 'trace-9' }, (message) => {
        byTrace.push(message);
      });

      await bus.emit(emitInput('sensor.temp', 'trace-9', 'ha-bridge'));
      await bus.emit(emitInput('sensor.temp', 'trace-8', 'other'));

      expect(bySource).toHaveLength(1);
      expect(byTrace).toHaveLength(1);
    });
  });

  describe('handler isolation', () => {
    it('records a bus.handlerError and keeps delivering when one handler throws', async () => {
      const recordEvent = new FakeRecordEvent();
      const bus = new EventBus(recordEvent);
      const received: BusMessage[] = [];
      bus.subscribe({}, () => {
        throw new Error('handler boom');
      });
      bus.subscribe({}, (message) => {
        received.push(message);
      });

      await bus.emit(emitInput('sensor.temp'));

      const errorFact = callOf(recordEvent.calls, 'bus.handlerError');
      expect(errorFact).toBeDefined();
      expect(errorFact?.traceId).toBe('trace-1');
      expect(errorFact?.payload).toMatchObject({ error: 'handler boom', name: 'sensor.temp' });
      expect(received).toHaveLength(1);
    });

    it('records a late bus.handlerError when an async handler rejects', async () => {
      const recordEvent = new FakeRecordEvent();
      const bus = new EventBus(recordEvent);
      bus.subscribe({}, () => Promise.reject(new Error('async boom')));

      await bus.emit(emitInput('sensor.temp'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      const errorFact = callOf(recordEvent.calls, 'bus.handlerError');
      expect(errorFact).toBeDefined();
      expect(errorFact?.payload).toMatchObject({ error: 'async boom', name: 'sensor.temp' });
    });

    it('records a signal handler error under a generated trace', () => {
      const recordEvent = new FakeRecordEvent();
      const bus = new EventBus(recordEvent);
      bus.subscribe({ topic: 'stream:x' }, () => {
        throw new Error('signal boom');
      });

      bus.broadcast({ topic: 'stream:x', payload: {} });

      const errorFact = callOf(recordEvent.calls, 'bus.handlerError');
      expect(errorFact).toBeDefined();
      expect(errorFact?.traceId).toBeTruthy();
      expect(errorFact?.payload).toMatchObject({ error: 'signal boom', name: 'stream:x' });
    });

    it('surfaces a failed recording of its own failure fact and keeps delivering', async () => {
      const recordEvent = new FakeRecordEvent();
      recordEvent.failFor.add('bus.handlerError');
      const bus = new EventBus(recordEvent);
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const received: BusMessage[] = [];
      bus.subscribe({}, () => {
        throw new Error('handler boom');
      });
      bus.subscribe({}, (message) => {
        received.push(message);
      });

      await bus.emit(emitInput('sensor.temp'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(spy).toHaveBeenCalledTimes(1);

      await bus.emit(emitInput('sensor.next'));
      expect(received).toHaveLength(2);
      expect(factOf(received[1]).type).toBe('sensor.next');
      spy.mockRestore();
    });
  });

  describe('backpressure', () => {
    it('detaches an overrun subscriber and records bus.subscriberOverrun', async () => {
      const recordEvent = new FakeRecordEvent();
      const bus = new EventBus(recordEvent);
      const received: BusMessage[] = [];
      bus.subscribe({}, (message) => {
        received.push(message);
        return new Promise<void>(() => {});
      });

      for (let i = 0; i < 257; i += 1) {
        await bus.emit(emitInput(`sensor.fact-${i}`));
      }

      expect(received).toHaveLength(256);
      expect(callOf(recordEvent.calls, 'bus.subscriberOverrun')).toBeDefined();
    });
  });

  describe('burst ordering', () => {
    it('delivers 1k facts to every matching subscriber in seq order', async () => {
      const bus = new EventBus(new FakeRecordEvent());
      const all: Fact[] = [];
      const sensorOnly: Fact[] = [];
      bus.subscribe({}, (message) => {
        if ('fact' in message) {
          all.push(message.fact);
        }
      });
      bus.subscribe({ types: ['sensor.*'] }, (message) => {
        if ('fact' in message) {
          sensorOnly.push(message.fact);
        }
      });

      for (let i = 0; i < 1000; i += 1) {
        const type = i % 2 === 0 ? 'sensor.even' : 'log.odd';
        await bus.emit(emitInput(type, `trace-${i}`));
      }

      expect(all).toHaveLength(1000);
      expect(sensorOnly).toHaveLength(500);
      for (let i = 1; i < all.length; i += 1) {
        const previous = all[i - 1];
        const current = all[i];
        if (!previous || !current) {
          continue;
        }
        expect(current.seq).toBeGreaterThan(previous.seq);
      }
    });
  });
});
