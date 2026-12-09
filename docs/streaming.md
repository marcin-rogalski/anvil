# Streaming

High-volume ephemeral content — a model's token stream above all — must not flood the log
or the global bus. The answer is a **stream registry** with start/terminal facts and
signal-only chunks. The decision, with the alternatives it beat, is ADR-0005.

## The mechanism

```ts
// producer (a capability, e.g. provider.startReply):
const stream = await ctx.openStream({ kind: 'reply' }); // → { streamId, push, close }
// the registry records stream.started — the producer never emits it

stream.push(chunk); // SIGNAL — stream:<id> topic only
// … thousands of chunks …

await stream.close({ kind: 'completed', text }); // FACT — the registry records the terminal
// the producer's other exit is stream.failed (error + reason);
// stream.aborted belongs to cancellation — the registry records it
```

```ts
// consumer (the chat view, a monitor, a logger — as many as want it):
for await (const chunk of ctx.attach(streamId)) render(chunk);
```

`ctx.attach(streamId)` returns a real async iterable. The consumer _writes_ an iterator;
it never _receives_ one in a payload — facts are JSON rows, an iterator is a live object
that cannot be logged, cannot be shared by multiple readers, and cannot outlive its producer
safely. The registry provides what a raw iterator could not:

- **Many readers.** Every attached consumer gets its own iterable over the same stream.
- **Enforced termination.** Any terminal fact — completed, aborted, failed — closes every
  attached iterable. Consumer loops end cleanly; nothing hangs.
- **Late attachers.** The registry buffers chunks for the run's duration, so a view opened
  mid-stream catches up from the buffer — the most recent chunks by default, or from a cursor.
- **Crash honesty.** A run that dies leaves `stream.started` with no terminal fact; the
  waterfall shows an incomplete run. No cleanup job, no lying log.

The capability-facing surface is typed in `@anvil/sdk` as `CapabilityStreams`; the runtime
wiring lands with the extension engine. `attach` is a `StreamRegistry` method, not a bus
one — the bus stays a generic fact/signal channel.

## The log math

`stream.started` + one terminal fact = **≤ 4 log rows per reply, regardless of token
count.** Chunks are signals on a `stream:<id>` topic: zero log rows, zero global-bus noise —
only attached subscribers receive them. This is the fact/signal line
(`docs/event-log.md`) doing its job: the log keeps truth (the final text, the outcome),
the bus keeps motion (the chunks). The claim is enforced by a test, not by hope: the
hexagon test pushes 4 000 chunks and finds exactly two stream rows in the log.

If durability of chunks is ever needed (resume a partial reply after a crash), it is a
retention decision added later without touching this shape — the terminal fact can carry a
reference, exactly like large payloads do.

## Cancellation

Stop propagates engine → stream directly: cancelling a run aborts its controller, and the
engine's abort watcher calls the registry's `cancelStreamsForTrace(runTraceId, reason)` —
every stream the trace still has open gets its terminal `stream.aborted` with the partial
text that arrived, and every attached iterable closes. The producer's own IO stops through
the run's signal on `ctx.signal`. The view renders what arrived. A node failure racing the
cancellation closes the run as cancelled, never as failed. A `critical`-priority interrupt
uses the same path (see `docs/triggers.md` and the flow cancellation rules).

## Through the bridge

A renderer never iterates the registry. `streams.attach {streamId, fromSeq?}` starts
forwarding, and chunks arrive as `streams.chunk` events: the bridge coalesces on a 50 ms
window, so a burst is one event, and the view may batch further per animation frame. The
tail flushes before the terminal fact is written, so chunks always precede their outcome.
`streams.detach` stops the forwarding and is idempotent.

The outcome is never an event: `stream.completed`, `stream.aborted` and `stream.failed` are
facts and reach the view through `facts.appended`, the same door everything else uses —
the durable/ephemeral line is not bent for the renderer. Attaching to a stream that
already terminated replays its buffer from the cursor; the view settles on the fact.

## Why not the alternatives

- **Delta facts** (`reply.delta` per token, logged): hundreds of rows per reply; every log
  query drowns in noise; retention becomes mandatory on day one.
- **Delta signals on the global bus**: better, but every subscriber pays filter costs for
  firehose traffic, and mid-stream attachers still miss context.
- **Streaming edges inside the flow graph**: every edge would carry partial data, "node
  finished" becomes ambiguous for a 30-second output, error/retry/cancel turn into per-edge
  concerns — and streaming would work only inside flows, leaving direct invocations and MCP
  tool calls without a path. With the registry, all invocation surfaces share one mechanism.

Control flow stays in the graph; content flows on the bus. The graph never sees a chunk.
