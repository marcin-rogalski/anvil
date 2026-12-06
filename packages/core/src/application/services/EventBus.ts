import type { BusFilter } from '../../domain/BusFilter';
import type { BusMessage, SignalMessage } from '../../domain/BusMessage';
import { BUS_HANDLER_ERROR, BUS_SUBSCRIBER_OVERRUN } from '../../domain/FactType';
import { BUS_SOURCE } from '../../domain/SourceRegistry';
import type {
  RecordEventInput,
  RecordEventPort,
  RecordEventResult,
} from '../ports/usecases/RecordEventPort';

export type BusHandler = (message: BusMessage) => void | Promise<void>;

interface Subscriber {
  readonly filter: BusFilter;
  readonly handler: BusHandler;
  pending: number;
}

export class EventBus {
  // In-flight async calls a subscriber may accumulate before we detach it; the emitter never waits.
  private static readonly maxPendingPerSubscriber = 256;

  readonly #recordEvent: RecordEventPort;
  readonly #subscribers: Subscriber[] = [];

  constructor(recordEvent: RecordEventPort) {
    this.#recordEvent = recordEvent;
  }

  async emit(input: RecordEventInput): Promise<RecordEventResult> {
    const result = await this.#recordEvent.recordEvent(input);
    const fact = result.status === 'recorded' ? result.fact : result.rejection;
    this.#dispatch({ fact });
    return result;
  }

  broadcast(signal: SignalMessage): void {
    this.#dispatch(signal);
  }

  subscribe(filter: BusFilter, handler: BusHandler): () => void {
    const subscriber: Subscriber = { filter, handler, pending: 0 };
    this.#subscribers.push(subscriber);
    return () => {
      const index = this.#subscribers.indexOf(subscriber);
      if (index !== -1) {
        this.#subscribers.splice(index, 1);
      }
    };
  }

  // Dispatch runs inline within emit so a subscriber sees the fact before emit resolves; handler
  // promises are never awaited, and a late rejection is recorded rather than surfacing to the caller.
  #dispatch(message: BusMessage): void {
    for (const subscriber of [...this.#subscribers]) {
      if (!this.#matches(subscriber.filter, message)) {
        continue;
      }
      if (subscriber.pending >= EventBus.maxPendingPerSubscriber) {
        this.#detach(subscriber, message);
        continue;
      }
      this.#deliver(subscriber, message);
    }
  }

  #deliver(subscriber: Subscriber, message: BusMessage): void {
    try {
      const outcome = subscriber.handler(message);
      if (outcome instanceof Promise) {
        subscriber.pending += 1;
        outcome
          .catch((error: unknown) => {
            this.#recordHandlerError(error, message);
          })
          .finally(() => {
            subscriber.pending -= 1;
          });
      }
    } catch (error) {
      this.#recordHandlerError(error, message);
    }
  }

  #detach(subscriber: Subscriber, message: BusMessage): void {
    const index = this.#subscribers.indexOf(subscriber);
    if (index !== -1) {
      this.#subscribers.splice(index, 1);
    }
    this.#recordBusFact(BUS_SUBSCRIBER_OVERRUN.type, message, { name: this.#messageName(message) });
  }

  #recordHandlerError(error: unknown, message: BusMessage): void {
    this.#recordBusFact(BUS_HANDLER_ERROR.type, message, {
      error: error instanceof Error ? error.message : String(error),
      name: this.#messageName(message),
    });
  }

  #recordBusFact(type: string, message: BusMessage, payload: unknown): void {
    const traceId = 'fact' in message ? message.fact.traceId : crypto.randomUUID();
    // The log is the bottom of the stack: a failed record has nowhere left to be reported.
    void this.#recordEvent
      .recordEvent({ type, source: BUS_SOURCE, traceId, payload })
      .catch((error: unknown) => {
        console.error(`anvil: could not record ${type}`, error);
      });
  }

  #messageName(message: BusMessage): string {
    return 'fact' in message ? message.fact.type : message.topic;
  }

  #matches(filter: BusFilter, message: BusMessage): boolean {
    if (filter.topic !== undefined) {
      if (!('topic' in message) || message.topic !== filter.topic) {
        return false;
      }
    }
    if (filter.types !== undefined) {
      const matched =
        'fact' in message &&
        filter.types.some((pattern) => this.#matchesType(pattern, message.fact.type));
      if (!matched) {
        return false;
      }
    }
    if (filter.sources !== undefined) {
      if (!('fact' in message) || !filter.sources.includes(message.fact.source)) {
        return false;
      }
    }
    if (filter.traceId !== undefined) {
      if (!('fact' in message) || message.fact.traceId !== filter.traceId) {
        return false;
      }
    }
    return true;
  }

  #matchesType(pattern: string, type: string): boolean {
    if (pattern.endsWith('*')) {
      return type.startsWith(pattern.slice(0, -1));
    }
    return pattern === type;
  }
}
