# 0021. Grants exempt gated operations from the gate's proposals

- Date: 2026-12-10
- Status: Accepted

## Context

The gate proposes every gated agent operation and runs none without a human decision. In
practice the same human approves the same operation over and over — a chat tool loop, a
settings save, a repeated MCP call — and the queue fills with decisions that would never
come out differently. The Approve button gains two standing consents: "Approve in this
session" and "Always approve".

The feature forces three questions: where a standing consent lives, how far it reaches,
and what the views may honestly promise.

## Decision

1. **A grant attaches to an operation approval, and only a `gated` class is ever granted.**
   A `humanAlways` operation always waits for a human decision: the class map owns what
   needs a human, and a destructive operation is never exempted by a standing consent.
   The approval's wire form carries its operation class, so a view offers the grant only
   where the gate would honour it.

2. **A session grant lives in the gate's memory; an always grant lives in the app
   preferences.** A session grant dies with the process — it is not stored and not re-asked
   after a restart. An always grant appends the operation to `alwaysApprovedOperationIds`,
   an app preference: it crosses the bridge like every preference, and its change is an
   `app.preferences.changed` fact (ADR-0014). The grant saves under the approval's trace
   with the decider's origin, so an agent decision fails safe into a nested proposal.

3. **The gate checks grants after the class and origin rules, and only for `gated`
   operations.** Free and human-originated operations execute as before; a granted gated
   operation executes without a proposal.

## Consequences

- The queue stops filling with repeat decisions the human would never make differently.
- A grant is inspected and changed through the same door as every other preference —
  settings or MCP — and its change is a fact.
- Later surfaces inherit the rule unchanged: a granted gated tool operation runs without a
  proposal; a `humanAlways` operation never does.

## Alternatives considered

- **Grants written into the operation class map.** Rejected: the map is the single source
  of what needs a human and is itself gated behind `approval.classMap.set`; letting a
  standing consent rewrite it mixes "what kind of operation is this" with "has this human
  already said yes to this one".
- **One-off approval only.** Rejected: the person named the two scopes, and repeat
  decisions are the queue's dominant content.
- **Session grants stored as facts.** Rejected: a session is a process lifetime; storing
  it would make a restart silently re-ask, and the log would grow consents that mean
  nothing next boot.
- **Always grants in a dedicated store.** Rejected: preferences already cross the bridge,
  merge stored values and announce each change as a fact; a second store would duplicate
  all three for one list of operation ids.
