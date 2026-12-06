import {
  STREAM_ABORTED,
  STREAM_COMPLETED,
  STREAM_DOUBLE_TERMINAL,
  STREAM_FAILED,
  STREAM_STARTED,
} from '../../domain/FactType';
import { STREAM_SOURCE } from '../../domain/SourceRegistry';
import type {
  StreamChunk,
  StreamHandle,
  StreamMeta,
  StreamTerminal,
} from '../../domain/StreamHandle';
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
  seq: number;
  evicted: number;
  terminal: StreamTerminal | undefined;
  readonly waiters: Set<StreamWaiter>;
}

export class StreamRegistry {
  // Chunks a stream may buffer for late attachers before the oldest are evicted.
  static readonly defaultBufferCap = 256;

  readonly #bus: EventBus;
  readonly #bufferCap: number;
  readonly #streams = new Map<string, StreamState>();

  constructor(bus: EventBus, bufferCap: number = StreamRegistry.defaultBufferCap) {
    this.#bus = bus;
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
      seq: 0,
      evicted: 0,
      terminal: undefined,
      waiters: new Set(),
    };
    this.#streams.set(streamId, state);
    await this.#bus.emit({
      type: STREAM_STARTED.type,
      source: STREAM_SOURCE,
      traceId: meta.traceId,
      payload: { streamId, kind: meta.kind, openedBy: meta.openedBy, openedAt: state.openedAt },
    });
    return {
      streamId,
      push: (chunk: StreamChunk) => this.#push(state, chunk),
      close: (outcome: StreamTerminal) => this.#emitTerminal(state, outcome),
    };
  }

  cancelStream(streamId: string, reason: string): Promise<void> {
    const state = this.#streams.get(streamId);
    if (!state) {
      throw new Error(`stream "${streamId}" is not open`);
    }
    const partial = state.buffer.map((entry) => entry.chunk).join('');
    state.controller.abort();
    return this.#emitTerminal(state, { kind: 'aborted', partial, reason });
  }

  abortSignalFor(streamId: string): AbortSignal | undefined {
    return this.#streams.get(streamId)?.controller.signal;
  }

  async *attach(streamId: string, options?: { fromSeq?: number }) {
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
}
