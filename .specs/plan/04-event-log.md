# Epic 04 — Event log

**Phase**: B — core engines
**Depends on**: 02
**Delivers**: the source of truth, working in full: facts append through one gate with type
and source registries, rejections are recorded as facts, and the query port pages over the
log with keyset cursors. Everything after this epic stores its durable state here or derives
from it. Doc: `docs/event-log.md`. ADR: 0003.

## Tasks

- [ ] Domain: `Fact` type (id ULID, seq, time, type, source, traceId, spanId?, parentSpanId?,
      priority?, payload) + invariants (required fields, type namespace shape, priority enum)
- [ ] `SqliteEventLog` (infrastructure/driven, implements `EventLogPort`): `facts` table,
      WAL, indexes on `(time)`, `(type)`, `(source)`, `(trace_id)`; seq assigned by the
      database (monotonic, gapless); migration runner (first migration only, forward-only)
- [ ] `RecordEventUsecase` (driving port + implementation): validates type against the type
      registry, source against the source registry, payload against the registered zod schema
      (when declared); appends via `EventLogPort`; on refusal appends the corresponding
      rejection fact (`log.typeRejected`, `log.sourceRejected`, `log.payloadRejected`) and
      returns a typed result — never throws at callers, never drops silently
- [ ] Type + source registries: registered at boot (seeded types: `log.*` rejections;
      registration usecases `RegisterEventType`, `RegisterSource` for later epics); duplicate
     /conflicting registration fails loudly
- [ ] Query port: `EventQueryPort.query({ types (prefix globs allowed), sources, traceId,
      from, to, after (seq cursor), limit })` — bounded, keyset-paginated; `getTrace(traceId)`
      convenience for waterfalls; no unbounded read path exists in the port
- [ ] Projection checkpoint store (same database): `projection_checkpoints(name, lastSeq,
      state)`; `ProjectionRunner` service: advance-incrementally from `lastSeq`, rebuild from
      zero when asked; first projection: `unprocessed` (facts of registered "addressed" types
      without a handling fact — minimal, proves the mechanism)
- [ ] Contract tests (`SqliteEventLog.int.test.ts`): append/read round-trip, seq monotonicity
      under concurrent appends, pagination stability (cursor never skips/duplicates under
      inserts), from/to boundary semantics, index usage via `EXPLAIN QUERY PLAN`
- [ ] Unit tests: registry validation matrix (unknown type/source, bad payload, each
      rejection fact shape), query filter combinations
- [ ] Composition: wire into `composedDriven/composedUsecases/composedDriving`; a
      `RecordEventEndpoint`-shaped scratch driver (CLI or test-only command) to append/query
      from outside, proving the hexagon end-to-end
- [ ] Docs: update `docs/event-log.md` if implementation forced changes; note any deviation
      in an ADR

## Acceptance

- A fact written through the usecase is queryable by every filter dimension and pages
  correctly across a 10k-fact seeded log (performance test: p95 query < 50 ms locally).
- Writing an unregistered type/appends a rejection fact instead; the log shows the refusal.
- The `unprocessed` projection advances incrementally and survives a rebuild.
- Contract tests run against real SQLite (temp file), not mocks.
