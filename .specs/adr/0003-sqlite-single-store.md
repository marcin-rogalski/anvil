# 3. SQLite as the single store

- Date: 2026-12-05
- Status: Accepted

## Context

Anvil persists four kinds of state: the fact log, flow revisions, extension settings and
approvals, and projection checkpoints. Monday split equivalent state across
`events.sqlite`, `providers.json`, `active_persona.txt`,
`approved_extension_hashes.json`, and renderer `localStorage` — the audit found the active
model alone had three competing sources of truth plus a hardcoded default. The owner's
priority for Anvil's storage is reproduction, revert capability, and bounded log size.

## Decision

**One SQLite database** (via `better-sqlite3`, WAL mode) holds everything durable:

- `facts` — the append-only log (ULID id, monotonic `seq`, time, type, source, trace
  fields, priority, payload).
- `flow_revisions` — content-addressed immutable flow versions (ADR-0004).
- `settings`, `approvals` — per-extension option values and hash-pin records.
- `projection_checkpoints` — `lastSeq` and derived state per projection for incremental folds.

All access goes through driven adapters behind ports (`EventLogPort`, `FlowStorePort`, …);
no table is reachable from application code directly. Extensions get no database access at
all — the log is written only through `RecordEventUsecase`.

## Consequences

- **Positive**: one file, zero-ops, transactional — "save revision + append fact" is atomic,
  which the git-backed alternative could not offer.
- **Positive**: keyset pagination on `seq` and indexes on `(time, type, source, trace_id)`
  make the query port O(log n) at any depth — Monday's full-log-read-per-operation failure
  (audit B9) is designed out.
- **Positive**: a single database makes backup, inspection (`sqlite3` CLI), and testing
  trivial; tests run against a real in-memory/temp file store, not a mock.
- **Negative**: writes serialize through one writer (WAL allows concurrent readers) —
  irrelevant at personal-app scale; a multi-writer requirement would change this decision.
- **Negative**: `better-sqlite3` is native — it must be rebuilt per Electron version
  (`electron-rebuild` in the build pipeline). Accepted, standard practice.

## Alternatives considered

- **Separate stores per concern** (log in SQLite, settings in JSON, approvals in JSON) —
  rejected: this is Monday's scattered-truth layout; atomicity across concerns is lost and
  every invariant becomes a two-phase write.
- **Git-backed storage for everything** — rejected for v1: no transactions with the log,
  file-watcher consistency issues inside Electron, and merge semantics nobody needs for
  single-user configuration. The `FlowStorePort` keeps git possible as a backend later.
- **Document/embedded store (e.g. Lowdb, NeDB)** — rejected: no query port with real
  filtering/pagination, no transactions, weaker typing discipline.
- **Postgres/remote DB** — rejected: Anvil is a local-first desktop core; a server
  dependency contradicts the concept.
