import type { Fact } from '../../domain/Fact';
import {
  STREAM_ABORTED,
  STREAM_COMPLETED,
  STREAM_DOUBLE_TERMINAL,
  STREAM_FAILED,
  STREAM_STARTED,
} from '../../domain/FactType';
import { STREAM_SOURCE } from '../../domain/SourceRegistry';
import type {
  IncompleteStream,
  StreamChunk,
  StreamHandle,
  StreamMeta,
  StreamTerminal,
} from '../../domain/StreamHandle';
import type { EventLogPort } from '../ports/adapters/EventLogPort';
import type { EventBus } from './EventBus';

interface BufferedChunk {
  readonly seq: number;
  readonly chunk: StreamChunk;
}

interface StreamWaiter {
  readonly queue: StreamChunk[];
  notify: (() => void) | undefined;
  done: boolean;
}

interface StreamState {
  readonly streamId: string;
  readonly meta: StreamMeta;
  readonly openedAt: string;
  readonly controller: AbortController;
  buffer: BufferedChunk[];
  text: string;
  seq: number;
  evicted: number;
  terminal: StreamTerminal | undefined;
  readonly waiters: Set<StreamWaiter>;
  resolveTerminated: () => void;
}

export class StreamRegistry {
  // Chunks a stream may buffer for late attachers before the oldest are evicted.
  static readonly defaultBufferCap = 256;

  readonly #bus: EventBus;
  readonly #eventLog: EventLogPort;
  readonly #bufferCap: number;
  readonly #streams = new Map<string, StreamState>();

  constructor(
    bus: EventBus,
    eventLog: EventLogPort,
    bufferCap: number = StreamRegistry.defaultBufferCap,
  ) {
    this.#bus = bus;
    this.#eventLog = eventLog;
    this.#bufferCap = bufferCap;
  }

  async openStream(meta: StreamMeta): Promise<StreamHandle> {
    const streamId = crypto.randomUUID();
    const state: StreamState = {
      streamId,
      meta,
      openedAt: new Date().toISOString(),
      controller: new AbortController(),
      buffer: [],
      text: '',
      seq: 0,
      evicted: 0,
      terminal: undefined,
      waiters: new Set(),
      resolveTerminated: () => {},
    };
    const terminated = new Promise<void>((resolve) => {
      state.resolveTerminated = resolve;
    });
    this.#streams.set(streamId, state);
    const started = await this.#bus.emit({
      type: STREAM_STARTED.type,
      source: STREAM_SOURCE,
      traceId: meta.traceId,
      payload: { streamId, kind: meta.kind, openedBy: meta.openedBy, openedAt: state.openedAt },
    });
    if (started.status !== 'recorded') {
      // A refused start leaves no stream: a handle the log never heard of would push into a void.
      this.#streams.delete(streamId);
      throw new Error(`stream.started was refused: ${started.reason}`);
    }
    return {
      streamId,
      push: (chunk: StreamChunk) => this.#push(state, chunk),
      close: (outcome: StreamTerminal) => this.#emitTerminal(state, outcome),
      terminated,
    };
  }

  cancelStream(streamId: string, reason: string): Promise<void> {
    const state = this.#streams.get(streamId);
    if (!state) {
      throw new Error(`stream "${streamId}" is not open`);
    }
    state.controller.abort();
    return this.#emitTerminal(state, { kind: 'aborted', partial: state.text, reason });
  }

  /** Cancels every stream a trace still has open; terminated ones are ignored, none throw. */
  async cancelStreamsForTrace(traceId: string, reason: string): Promise<void> {
    for (const state of [...this.#streams.values()]) {
      if (state.meta.traceId !== traceId || state.terminal !== undefined) {
        continue;
      }
      await this.cancelStream(state.streamId, reason);
    }
  }

  abortSignalFor(streamId: string): AbortSignal | undefined {
    return this.#streams.get(streamId)?.controller.signal;
  }

  /** Whether the registry still knows the stream; a terminated one still replays its buffer. */
  has(streamId: string): boolean {
    return this.#streams.has(streamId);
  }

  // The log is the truth about dead streams: a started fact with no terminal fact is a run
  // that died. No cleanup writes — the absence is the record.
  async incompleteStreams(): Promise<IncompleteStream[]> {
    const started = new Map<string, IncompleteStream>();
    const terminated = new Set<string>();
    let after = 0;
    for (;;) {
      const page = await this.#eventLog.query({
        types: [
          STREAM_STARTED.type,
          STREAM_COMPLETED.type,
          STREAM_ABORTED.type,
          STREAM_FAILED.type,
        ],
        after,
        limit: 500,
      });
      if (page.length === 0) {
        break;
      }
      for (const fact of page) {
        const streamId = this.#streamIdOf(fact);
        if (streamId === undefined) {
          continue;
        }
        if (fact.type === STREAM_STARTED.type) {
          const incomplete = this.#toIncompleteStream(fact);
          if (incomplete) {
            started.set(streamId, incomplete);
          }
        } else {
          terminated.add(streamId);
        }
      }
      const last = page[page.length - 1];
      if (!last) {
        break;
      }
      after = last.seq;
    }
    return [...started.values()].filter((stream) => !terminated.has(stream.streamId));
  }

  async *attach(streamId: string, options?: { fromSeq?: number | undefined }) {
    const state = this.#streams.get(streamId);
    if (!state) {
      throw new Error(`stream "${streamId}" is not open`);
    }
    const fromSeq = options?.fromSeq ?? 0;
    const waiter: StreamWaiter = { queue: [], notify: undefined, done: false };
    state.waiters.add(waiter);
    try {
      for (const entry of [...state.buffer]) {
        if (entry.seq >= fromSeq) {
          yield entry.chunk;
        }
      }
      for (;;) {
        const next = waiter.queue.shift();
        if (next !== undefined) {
          yield next;
          continue;
        }
        if (waiter.done || state.terminal !== undefined) {
          return;
        }
        await new Promise<void>((resolve) => {
          waiter.notify = resolve;
        });
        waiter.notify = undefined;
      }
    } finally {
      state.waiters.delete(waiter);
    }
  }

  #push(state: StreamState, chunk: StreamChunk): void {
    if (state.terminal !== undefined) {
      return;
    }
    // Accumulated past the buffer cap: an aborted partial is the text that arrived, not the buffered tail.
    state.text += chunk;
    state.seq += 1;
    state.buffer.push({ seq: state.seq, chunk });
    if (state.buffer.length > this.#bufferCap) {
      state.buffer.shift();
      state.evicted += 1;
    }
    this.#bus.broadcast({ topic: `stream:${state.streamId}`, payload: chunk });
    this.#wakeWaiters(state, chunk);
  }

  async #emitTerminal(state: StreamState, outcome: StreamTerminal): Promise<void> {
    if (state.terminal !== undefined) {
      await this.#bus.emit({
        type: STREAM_DOUBLE_TERMINAL.type,
        source: STREAM_SOURCE,
        traceId: state.meta.traceId,
        payload: {
          streamId: state.streamId,
          attempted: outcome.kind,
          alreadyTerminal: state.terminal.kind,
        },
      });
      return;
    }
    state.terminal = outcome;
    state.resolveTerminated();
    for (const waiter of state.waiters) {
      waiter.done = true;
      waiter.notify?.();
    }
    await this.#bus.emit({
      type: this.#terminalFactType(outcome.kind),
      source: STREAM_SOURCE,
      traceId: state.meta.traceId,
      payload: this.#terminalPayload(state, outcome),
    });
  }

  #wakeWaiters(state: StreamState, chunk: StreamChunk): void {
    for (const waiter of state.waiters) {
      waiter.queue.push(chunk);
      waiter.notify?.();
    }
  }

  #terminalFactType(kind: StreamTerminal['kind']): string {
    if (kind === 'completed') {
      return STREAM_COMPLETED.type;
    }
    if (kind === 'aborted') {
      return STREAM_ABORTED.type;
    }
    return STREAM_FAILED.type;
  }

  #terminalPayload(state: StreamState, outcome: StreamTerminal): Record<string, unknown> {
    if (outcome.kind === 'completed') {
      return {
        streamId: state.streamId,
        kind: state.meta.kind,
        openedBy: state.meta.openedBy,
        openedAt: state.openedAt,
        evicted: state.evicted,
        text: outcome.text,
      };
    }
    if (outcome.kind === 'aborted') {
      return {
        streamId: state.streamId,
        kind: state.meta.kind,
        openedBy: state.meta.openedBy,
        openedAt: state.openedAt,
        evicted: state.evicted,
        partial: outcome.partial,
        reason: outcome.reason,
      };
    }
    return {
      streamId: state.streamId,
      kind: state.meta.kind,
      openedBy: state.meta.openedBy,
      openedAt: state.openedAt,
      evicted: state.evicted,
      error: outcome.error,
      reason: outcome.reason,
    };
  }

  #streamIdOf(fact: Fact): string | undefined {
    const streamId = this.#payloadRecord(fact.payload)?.streamId;
    return typeof streamId === 'string' ? streamId : undefined;
  }

  #toIncompleteStream(fact: Fact): IncompleteStream | undefined {
    const record = this.#payloadRecord(fact.payload);
    if (!record) {
      return undefined;
    }
    const { streamId, kind, openedBy, openedAt } = record;
    if (
      typeof streamId !== 'string' ||
      typeof kind !== 'string' ||
      typeof openedBy !== 'string' ||
      typeof openedAt !== 'string'
    ) {
      return undefined;
    }
    return { streamId, traceId: fact.traceId, kind, openedBy, openedAt };
  }

  #payloadRecord(payload: unknown): Record<string, unknown> | undefined {
    if (typeof payload !== 'object' || payload === null) {
      return undefined;
    }
    return payload as Record<string, unknown>;
  }
}
