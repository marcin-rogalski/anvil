/**
 * The stream surface of a capability's context: openStream produces a stream whose chunks
 * flow as signals, attach consumes one. The invoke gate assembles it per invocation.
 */
export interface CapabilityStreams {
  openStream(input: OpenStreamInput): Promise<StreamProducer>;
  attach(streamId: string, options?: AttachOptions): AsyncIterable<string>;
  /** Ends a stream early with the partial text; a cancelled stream is aborted, not completed. */
  cancel(streamId: string, reason: string): Promise<void>;
}

/** What a capability declares when opening a stream; the runtime supplies the trace and the opener. */
export interface OpenStreamInput {
  readonly kind: string;
}

/** The producer side of an open stream: push chunks, then close once with the outcome. */
export interface StreamProducer {
  readonly streamId: string;
  push(chunk: string): void;
  close(outcome: StreamOutcome): Promise<void>;
  /** Resolves when the stream ends however it ended: the producer can stop pushing on cancel. */
  readonly terminated: Promise<void>;
}

/** How a producer ends its stream; a cancelled stream is closed by the registry instead. */
export type StreamOutcome =
  | { readonly kind: 'completed'; readonly text: string }
  | { readonly kind: 'failed'; readonly error: string; readonly reason: string };

/** Attach options: `fromSeq` replays the buffer from a chunk cursor. */
export interface AttachOptions {
  readonly fromSeq?: number | undefined;
}
