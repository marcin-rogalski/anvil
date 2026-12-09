export type StreamChunk = string;

export type StreamTerminal =
  | { readonly kind: 'completed'; readonly text: string }
  | { readonly kind: 'aborted'; readonly partial: string; readonly reason: string }
  | { readonly kind: 'failed'; readonly error: string; readonly reason: string };

export interface StreamMeta {
  readonly traceId: string;
  readonly kind: string;
  readonly openedBy: string;
}

export interface StreamHandle {
  readonly streamId: string;
  push(chunk: StreamChunk): void;
  close(outcome: StreamTerminal): Promise<void>;
  /** Resolves when the stream ends however it ended: the producer can stop pushing on cancel. */
  readonly terminated: Promise<void>;
}

export interface IncompleteStream {
  readonly streamId: string;
  readonly traceId: string;
  readonly kind: string;
  readonly openedBy: string;
  readonly openedAt: string;
}
