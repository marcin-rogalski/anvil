# Epic 05 — Event bus

**Phase**: B — core engines
**Depends on**: 04
**Delivers**: dispatch, working in full: one bus carrying facts (logged + dispatched) and
signals (dispatched only), with typed subscriptions. The log becomes live — every recorded
fact reaches subscribers in the same operation. Doc: `docs/event-log.md` (facts vs signals).

## Tasks

- [x] Domain: bus message types — `FactMessage` (a persisted fact + dispatch metadata) and
      `SignalMessage` (ephemeral, topic + payload); subscription filter type (type patterns
      incl. `prefix.*`, optional source/trace filters, priority pass-through)
- [x] `EventBus` service (application/services): `emit(fact)` → append via
      `RecordEventUsecase` → dispatch to matching subscribers; `broadcast(signal)` → dispatch
      only; rejected facts (from the record usecase) still dispatch their rejection fact
- [x] Subscription API: `subscribe(filter, handler)` → unsubscribe handle; handlers isolated
      — one throwing handler never breaks delivery to others (error captured, `bus.handlerError`
      fact emitted, delivery continues)
- [x] Delivery semantics: synchronous within the emitting operation for facts (order = seq
      order per subscriber); async-safe for handlers that return promises (bus does not await;
      it tracks and surfaces late errors) — documented decision, tested
- [x] Topic namespaces: reserved topic forms — `stream:<id>` (owned by epic 06, bus provides
      the topic mechanism), `trace:<id>` (all facts/signals of one trace, for attach-style
      consumers) (scope: the bus routes signals by topic via `BusFilter.topic` now; `trace:<id>`
      attach over facts lands in epic 06 with its consumers — facts filter by `traceId`, and a
      topic form for facts would answer the same question twice)
- [x] Backpressure guard: per-subscriber queue bound; an overrun subscriber is detached with
      a `bus.subscriberOverrun` fact and logged (never silently dropped, never blocks emitter)
      (deviation: the bound counts in-flight async handler calls per subscriber — a synchronous
      handler can never overrun, an async one that falls behind is detached before it can load
      the emitter)
- [x] Wire bus into `RecordEventUsecase` path: recording a fact = append + dispatch atomically
      per subscriber (append failure ⇒ no dispatch; dispatch is post-commit) (deviation: the bus
      wraps the usecase — `emit` awaits `recordEvent` and dispatches only once the append commits,
      so the usecase itself stays pure and a failed append never dispatches)
- [x] Contract tests: emit→subscribe round-trip for facts and signals; filter matrix;
      handler isolation; overrun detach; ordering under burst (1k facts, multiple subscribers)
      (unit tests on the bus with a faked gate; the hexagon integration test proves the same
      round-trip, the silent broadcast, and the handler-error fact against real SQLite)
- [x] SDK surface (types only, runtime lands in epic 07): `ctx.emit` / `ctx.broadcast`
      signatures defined in `packages/sdk` so capabilities can be typed against the bus now
      (`CapabilityBus`: `emit` takes type/payload/priority and answers recorded-or-refused;
      `broadcast` takes topic/payload; source, trace and time are the runtime's)
- [x] Docs: `docs/event-log.md` — confirm fact/signal section matches implementation; note
      delivery-semantics decision (sync dispatch) — ADR if it contradicts docs
      (the Dispatch section records sync dispatch, handler isolation and overrun detach; the
      fact/signal table already matched the implementation, so no ADR was needed)

## Acceptance

- Recording a fact via the usecase makes it observable by a live subscriber in the same
  call; broadcasting a signal is observable without any log row existing.
- A subscriber that throws does not affect other subscribers; the failure is a fact.
- An overrun subscriber is detached and recorded, and the emitter never blocks on it.
- 1k-fact burst: every matching subscriber receives all facts in seq order.
