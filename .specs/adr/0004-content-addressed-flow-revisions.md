# 4. Content-addressed append-only flow revisions

- Date: 2026-12-05
- Status: Accepted

## Context

Flows are data documents edited from three surfaces: the canvas designer, code (shipped
flows), and MCP (agents authoring flows). Requirements from the owner: reproduce any past
run against the exact flow shape that ran, revert to previous shapes, keep log size bounded;
sharing and branching are explicitly *not* wanted. Monday's lesson on state: whatever is
versioned must have exactly one home, or sources diverge.

## Decision

Flows are versioned as **immutable, content-addressed revisions** in SQLite, behind
`FlowStorePort` (adapter: `SqliteFlowStore`):

- Every save appends a revision: the full flow JSON; its id is the **SHA-256 of the
  canonical content** — a real, verifiable "commit id" without git machinery.
- The log carries **pointers only**: `flow.run.started { flowId, revisionId }`. Flow bodies
  never enter the log, so log size is independent of flow history, and any run fact resolves
  to the exact shape that executed.
- **Append-only**: history is never rewritten. Revert = write the old shape as a new head.
- **Status**: revisions are `active` (trigger registered, can fire) or `proposed` (agent-
  authored via MCP; registered nowhere; fires nothing until a human activates). Approval
  decisions are themselves facts in the log.

## Consequences

- **Positive**: reproduction and revert — the two stated requirements — fall out of one
  mechanism (immutable content-addressed history + pointers in the log).
- **Positive**: atomic "save revision" together with any related fact, same database (ADR-0003).
- **Positive**: agent-authored changes are structurally safe: `proposed` cannot fire, and
  the approval trail is queryable from the log like everything else.
- **Positive**: typed diffs are possible in review UIs — revisions are structured flow
  documents, not text blobs.
- **Negative**: no branching or merging; concurrent edits resolve as "fork a new revision
  from the same parent" or reject-and-reload. Accepted: single-user local tool; merge
  tooling for JSON flows would be ceremony.
- **Negative**: storage grows with edit frequency (full snapshots, not deltas). Accepted:
  flow documents are small; delta storage is premature optimization.

## Alternatives considered

- **Real git backend from the start** (isomorphic-git, flows as files) — rejected: history/
  diff/branching/sync it offers is mostly unneeded; it costs transactions with the log,
  file-consistency machinery inside Electron, and merge-conflict UX for a single user. The
  port keeps git as a drop-in backend if distribution ever matters.
- **Flow definitions as facts in the log** (pure event-sourcing of configuration) —
  rejected: bloats the log with full documents on every edit, mixes "what happened" with
  "what is configured", and makes current-state queries a fold over revision noise. Pointers
  in the log + bodies in the store keep both concerns clean.
- **Mutable flow rows with an audit column** — rejected: overwrite history loses the exact
  executed shape unless every save snapshots anyway; content-addressing makes the snapshot
  the primary key instead of an accessory.
- **Plain revision table without content addressing** (autoincrement ids) — rejected: loses
  verifiability (a run fact's pointer cannot prove which bytes ran) and deduplication of
  no-op saves.
