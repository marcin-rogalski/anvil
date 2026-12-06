# Epic 08 — Flow store & revisions

**Phase**: C — flows
**Depends on**: 04, 07
**Delivers**: flows as versioned data, working in full: flow documents validated by zod,
saved as immutable content-addressed revisions behind `FlowStorePort`, with `active` /
`proposed` status and the management usecases (save, list, get, activate, revert). No
execution yet — that is epic 09. Doc: `docs/flows.md`. ADR: 0004.

## Tasks

- [x] Domain + schemas: `Flow` (`id`, `name`, `trigger`, `nodes[]`, `edges[]`), `FlowNode`
      (`capability` id or `binding` expression, `params`, `provides`/`consumes`), `FlowEdge`,
      `Trigger` discriminated union (`event` | `http` | `cron` | `once` | `manual`) — all zod,
      exported from sdk so designers/MCP/extensions share one definition (ADR-0008)
- [x] Canonical JSON serialization (stable key order) + SHA-256 revision id; identical
      content ⇒ identical id (dedup test)
- [x] `SqliteFlowStore` (driven, implements `FlowStorePort`): `flow_revisions` table
      (revisionId, flowId, content, status, author, createdAt — append-only, no UPDATE of
      content), `flows` head pointer table (flowId → current revisionId, status); migrations
      forward-only
- [x] `ManageFlowUsecase` family: `SaveFlow` (writes revision; if content unchanged → no-op
      returning the existing head; agent-authored saves land as `proposed`), `ListFlows`
      (head + status filter), `GetRevision` / `ListRevisions` (history), `ActivateRevision`
      (proposed → active; approval-gated — hook point for epic 15, direct in v1 tests),
      `RevertToRevision` (writes old content as a **new** head; history never rewritten),
      `DeactivateFlow` (head marked inactive; triggers deregister — consumed by epics 11/12)
- [x] Validation at save: node capability ids exist in `CapabilityRegistryPort` (epic 07);
      edge endpoints reference declared nodes; binding expressions well-formed; trigger
      schema per kind valid (http method+path shape, cron expression parses — via the
      scheduler library now, registry later)
- [x] Facts: every management action appends (`flow.saved`, `flow.activated`,
      `flow.reverted`, `flow.deactivated`, `flow.rejected`) with `{ flowId, revisionId }` —
      the log records configuration history as events; run pointers (epic 09) follow the
      same shape
- [x] Contract tests: save→head resolution; dedup (same content, new save, no new revision);
      revert creates new head with old content; proposed revisions invisible to trigger
      matching (unit-level: status filter); revision immutability (no update path exists —
      port surface proves it)
- [x] Performance test: 1k revisions of one flow — history query and head resolution bounded
- [x] Docs: confirm `docs/flows.md` versioning section matches; ADR only on deviation

## Acceptance

- A flow saves, versions, reverts, and deactivates entirely through usecases; every action
  is a fact in the log with its revision pointer.
- Re-saving identical content does not grow history.
- Capability-id validation rejects flows referencing unknown capabilities (with a fact).
- All store tests run against real SQLite.

## Deviations

- The trigger union discriminates on a `kind` field (`event` | `http` | `cron` | `once` |
  `manual`); `docs/triggers.md` shows payload shapes without it. The union needs a literal
  discriminator to be a zod discriminated union.
- Cron validation at save is a structural 5-field parse (field count, ranges, lists,
  steps); name fields (`JAN`, `MON`) and `?`/`L`/`W`/`#` are refused. Full cron semantics
  and the scheduler library arrive with epic 12, which owns the scheduler.
- The "ManageFlowUsecase family" is four driving ports and usecases — `SaveFlow`,
  `ActivateRevision`, `RevertToRevision`, `DeactivateFlow` — one business operation each.
  The read verbs (`ListFlows`, `GetRevision`, `ListRevisions`) are queries on
  `FlowStorePort`: pure reads hold no rule, and a usecase wrapping one would be a
  pass-through. Surfaces that need them get a read surface when they arrive (epic 09).
- `flow.rejected` carries `{ flowId, reason }`, not `{ flowId, revisionId }`: a rejected
  action writes no revision, so there is no revision id to point at. `flowId` is extracted
  from the document when it is a string, `''` otherwise.
- The head moves on every save that changes content. An agent save therefore parks the
  head at a `proposed` revision — its trigger fires nothing until a human activates it —
  and re-saving unchanged content is a no-op that cannot move the head, so a re-save
  cannot flip an active head back to proposed.
