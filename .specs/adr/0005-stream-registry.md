# 5. Streaming via a stream registry with start/terminal facts

- Date: 2026-12-05
- Status: Accepted

## Context

Model replies stream token-by-token. Anvil's log must not explode (owner's explicit
concern), the global bus must not become a firehose every subscriber filters through, and
the flow graph must stay typed and simple. The owner proposed start/end events with an async
iterator as payload; the payload part cannot work as stated (iterators are live objects: not
JSON-serializable for log rows, single-reader, and unsafe to outlive their producer), but
the start/end shape is right. This ADR records the realized form.

## Decision

High-volume ephemeral content flows through a **stream registry**, not through facts or
graph edges:

- A producing capability calls `openStream` and receives `{ streamId, push, close }`.
- Lifecycle is **facts**: `stream.started`, then exactly one of `stream.completed` /
  `stream.aborted` / `stream.failed` — ≤ 4 log rows per stream regardless of volume.
- Chunks are **signals** on a `stream:<id>` topic: zero log rows, delivered only to
  attached subscribers.
- Consumers call `bus.attach(streamId)`, which returns a real async iterable; the engine
  closes every attached iterable on any terminal fact (enforced termination), buffers chunks
  for the run's duration (late attachers catch up), and propagates cancellation
  (`AbortSignal` → producer → `stream.aborted` with partial text).

## Consequences

- **Positive**: log cost per reply is constant; queries stay clean; retention is never
  forced.
- **Positive**: one mechanism serves every surface — flows, direct capability calls, MCP
  tool calls all stream the same way; no streaming path is special-cased for the graph.
- **Positive**: consumers still write `for await (const chunk of …)` — the ergonomic the
  owner wanted — while the wire carries an id, not a live object.
- **Positive**: crashed runs are honest: `stream.started` without a terminal fact renders as
  an incomplete run in the waterfall; no cleanup jobs.
- **Negative**: the registry is engine state (buffered chunks, attached iterables) that must
  be cleaned up on terminal facts — a small lifetime-management surface the engine owns and
  tests must cover.
- **Negative**: chunk durability is not provided (a crash loses in-flight chunks; the final
  text is only logged on completion). Accepted for v1; terminal facts can carry a reference
  later without changing this shape.

## Alternatives considered

- **Delta facts** (`reply.delta` per token, logged) — rejected: hundreds of rows per reply;
  log queries drown; retention becomes mandatory on day one. This was the owner's "log will
  explode" objection, correctly aimed.
- **Delta signals on the global bus** — rejected: better than facts, but every subscriber
  pays filter costs for firehose traffic and mid-stream attachers miss context.
- **Async iterator inside the event payload** (as originally proposed) — rejected: facts
  must be JSON-serializable; iterators are single-reader, cannot be logged, and dangle when
  a producer errors or a consumer outlives the run. The registry provides iterator
  *ergonomics* with id-based *plumbing*.
- **Streaming edges inside the flow graph** — rejected: partial-data edges, ambiguous
  "node finished" semantics, per-edge error/retry/cancel complexity, and streaming that only
  works inside flows. Control flow stays in the graph; content flows on the bus.
