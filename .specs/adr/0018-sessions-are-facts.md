# 18. Sessions are facts; fork and resume replay them

- Date: 2026-12-09
- Status: Accepted

## Context

Epic 24 builds the chat as four extensions wired by flows. Sessions need to survive a
restart: a person closes the app, opens it again, and the conversation is still there. The
list, the history, the pin and the fork all need to replay from somewhere.

The architecture refuses a second source of truth beside the log. A session store owned by
the `sessions` extension would be that second source: the log would say one thing and the
store another, and the two would drift. The log is the single source of truth; sessions
must live there.

## Decision

A session is a sequence of facts in the log. The `sessions` extension declares the fact
types and the projections that fold them into the list and the history:

- `session.started` — the conversation opens, with its first prompt or a title.
- `session.renamed` — the person changes the title.
- `session.pinned` and `session.unpinned` — the person pins or unpins the session.
- `session.archived` — the person archives the session; it leaves the list but stays in the
  log.
- `session.forked` — the person forks the session at a fact; the new session names the
  parent and the fact it forks at.

The list and the history are projections: pure folds over facts, one registered definition
per concept, advanced incrementally from `lastSeq`. A restart replays them; nothing else
stores a conversation.

## Consequences

- A session is whole after a restart: the log carries every fact, and the projections replay
  them.
- Forking is a fact, not a copy: the new session names the parent and the fact it forks at;
  the history replays from there.
- The `sessions` extension owns the fact types and the projections; no other extension stores
  a conversation.
- The chat UI's port is unaffected: `chat-ui.showSessions` is fed by a flow that calls
  `sessions.list`; the UI knows nothing about facts or projections.

## Alternatives considered

- **A store owned by the extension.** A SQLite table or a JSON file beside the log. It lost
  because it is a second source of truth beside the log, which the architecture refuses: the
  log would say one thing and the store another, and the two would drift.
- **Sessions as a projection only, no facts.** The extension folds events from the flow
  engine into a projection without declaring fact types. It lost because the log needs to
  record that a session started, was renamed, was pinned; without facts, the log cannot
  replay the session and the architecture's "the log is truth" breaks.
