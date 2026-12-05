# Streaming

High-volume ephemeral content — a model's token stream above all — must not flood the log
or the global bus. The answer is a **stream registry** with start/terminal facts and
signal-only chunks. The decision, with the alternatives it beat, is ADR-0005.

## The mechanism

```ts
// producer (a capability, e.g. provider.chat):
const stream = ctx.openStream({ trace, kind: "reply" })  // → { streamId, push, close }
ctx.emit({ type: "stream.started", streamId, … })        // FACT — logged

stream.push(chunk)                                       // SIGNAL — stream:<id> topic only
// … thousands of chunks …

ctx.emit({ type: "stream.completed", streamId, text })   // FACT — logged
// terminal variants: stream.aborted (cancel), stream.failed (error + reason)
```

```ts
// consumer (the chat view, a monitor, a logger — as many as want it):
for await (const chunk of bus.attach(streamId)) render(chunk);
```

`bus.attach(streamId)` returns a real async iterable. The consumer _writes_ an iterator;
it never _receives_ one in a payload — facts are JSON rows, an iterator is a live object
that cannot be logged, cannot be shared by multiple readers, and cannot outlive its producer
safely. The registry provides what a raw iterator could not:

- **Many readers.** Every attached consumer gets its own iterable over the same stream.
- **Enforced termination.** Any terminal fact — completed, aborted, failed — closes every
  attached iterable. Consumer loops end cleanly; nothing hangs.
- **Late attachers.** The registry buffers chunks for the run's duration, so a view opened
  mid-stream catches up from the beginning (or from a cursor).
- **Crash honesty.** A run that dies leaves `stream.started` with no terminal fact; the
  waterfall shows an incomplete run. No cleanup job, no lying log.

## The log math

`stream.started` + one terminal fact = **≤ 4 log rows per reply, regardless of token
count.** Chunks are signals on a `stream:<id>` topic: zero log rows, zero global-bus noise —
only attached subscribers receive them. This is the fact/signal line
(`docs/event-log.md`) doing its job: the log keeps truth (the final text, the outcome),
the bus keeps motion (the chunks).

If durability of chunks is ever needed (resume a partial reply after a crash), it is a
retention decision added later without touching this shape — the terminal fact can carry a
reference, exactly like large payloads do.

## Cancellation

Stop propagates engine → capability → stream: the run's `AbortSignal` reaches the producing
capability, `push` halts, the capability emits `stream.aborted` with the partial text, and
every attached iterable closes. The view renders what arrived. A `critical`-priority
interrupt uses the same path (see `docs/triggers.md` and the flow cancellation rules).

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
