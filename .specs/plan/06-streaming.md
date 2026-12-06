# Epic 06 — Streaming

**Phase**: B — core engines
**Depends on**: 05
**Delivers**: high-volume ephemeral content, working in full: the stream registry with
start/terminal facts, chunk-only signals on `stream:<id>` topics, attachable async iterables
with enforced termination and late-attacher buffering. ≤ 4 log rows per stream regardless of
volume. Doc: `docs/streaming.md`. ADR: 0005.

## Tasks

- [x] Domain: `StreamHandle` (`streamId`, `push(chunk)`, `close()`), stream meta
      (traceId, kind, openedBy capability, openedAt), terminal fact payload shapes
      (`completed` with final text/ref, `aborted` with partial, `failed` with error+reason)
      (`close` takes the terminal and is async; `StreamChunk` is a string; `openedAt` is
      stamped by the registry, not passed to `openStream`)
- [x] `StreamRegistry` (application/services): `openStream(meta)` → handle + emits
      `stream.started` fact; `push` → signal on `stream:<id>` topic + bounded per-stream
      buffer (configurable cap; overrun → oldest-chunk eviction with a counter in the
      terminal fact, never unbounded memory); terminal emission closes the stream and
      detaches all iterators
      (`openStream` is async — it awaits `stream.started` so a failed append surfaces; the
      buffer cap is a registry-level default, configurable per registry)
- [x] `bus.attach(streamId, { fromSeq? })` → async iterable of chunks: replays buffer from
      `fromSeq` (late attacher catch-up), then live; completes when a terminal fact for the
      stream is observed; throws/ends cleanly if the stream is already terminal at attach time
      (deviation: attach is a `StreamRegistry` method, not `bus.attach` — the bus stays a
      generic fact/signal channel, and a `bus.attach` would only forward to the registry
      across a bus↔registry construction cycle; it replays from `fromSeq` then live, ends on
      the terminal, and attaching to a terminal stream replays then ends cleanly)
- [x] Terminal facts as the single source of stream end-state: `stream.completed` /
      `stream.aborted` / `stream.failed` — exactly one per stream (enforced: second terminal
      attempt is a no-op + `stream.doubleTerminal` rejection fact)
      (the terminal is marked synchronously before the fact is emitted, so a racing second
      terminal is refused; the rejection fact records what was attempted vs the first kind)
- [x] Cancellation path: `cancelStream(streamId, reason)` → emits `stream.aborted` with
      partial content; registry exposes the producer's `AbortSignal` so capabilities can
      observe cancellation (contract documented for epic 09's run cancellation)
      (`cancelStream` aborts the producer's `AbortController` and records aborted with the
      buffered partial; `abortSignalFor` exposes the signal)
- [x] Crash honesty: on boot, streams with `stream.started` and no terminal fact within the
      same process lifetime are marked incomplete — query helper `incompleteStreams()` used
      by the waterfall (no cleanup writes; the log tells the truth)
      (`incompleteStreams()` pages the log by keyset cursor and reports started-without-terminal
      streams; the waterfall that consumes it arrives with the log-explorer view)
- [x] Contract tests: open→push×N→complete yields exactly 2–4 facts + N signals; attach
      mid-stream replays buffer then live; two concurrent attachers on one stream; terminal
      closes all iterators (no hang); double-terminal rejected; buffer overrun evicts and
      counts; cancel produces aborted with partial text
      (unit tests cover the attach, cancel, double-terminal and overrun behaviour; the
      hexagon proves the log math against real SQLite — 4 000 chunks write exactly
      `stream.started` + `stream.completed`, every chunk arrives as a signal, a mid-stream
      attach replays then goes live, and cancel ends the iterator with the partial)
- [x] Performance test: 10k chunks — registry memory bounded by buffer cap, attach latency
      stable, no signal loss for attached subscribers
      (10 000 chunks: per-chunk delivery p95 under 50 ms, a late attacher replays exactly
      the buffer cap with the eviction counted in the terminal fact, and every chunk
      reaches both a bus subscriber and the attached iterator)
- [x] SDK: `openStream` / `attach` exposed to capabilities (runtime wiring completed in
      epic 07 when `ctx` exists; types land now)
      (`packages/sdk` gains a `CapabilityStreams` surface — `openStream`/`attach`, the
      `StreamProducer` handle and the completed/failed `StreamOutcome`; the runtime supplies
      trace and opener, exactly as `CapabilityBus` does)
- [x] Docs: verify `docs/streaming.md` matches; log-math claim (≤4 rows) proven by a test
      (`docs/streaming.md` and `docs/architecture.md` now show the implemented shape —
      async `openStream`, registry-recorded facts, `ctx.attach`, `cancelStream`-driven
      cancellation; the ≤4-rows claim is enforced by the hexagon test)

## Acceptance

- A 4 000-token simulated reply writes exactly `stream.started` + `stream.completed` to the
  log; 4 000 chunks exist only as signals.
- A view attaching mid-stream receives earlier buffered chunks then live chunks; stopping
  mid-stream ends its iterable without a hang.
- Cancelling a stream emits `aborted` with the partial text and closes every attacher.
- The ≤4-rows claim is enforced by a test, not by hope.
