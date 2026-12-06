# Epic 15 — Approval gate

**Phase**: D — surfaces
**Depends on**: 04, 09, 14
**Delivers**: the human-in-the-loop boundary, working in full: sensitive and agent-originated
operations produce `approval.pending` facts instead of executing; humans approve or reject in
the UI; decisions are facts; the gate covers flow activation (proposed → active), sensitive
usecase operations, and the `critical` interrupt path into runs. Doc: `docs/mcp.md`
(approval gate section), `docs/flows.md` (proposed status).

## Tasks

- [x] Domain: `ApprovalRequest` (id, subject: what is proposed — flow revision / settings
      change / operation class, origin: agent id or user, requestedAt, payload snapshot),
      facts: `approval.pending`, `approval.approved`, `approval.rejected`,
      `approval.expired`
- [x] Operation classes configuration (not in prompts — in config, per the principles):
      `free` (reads, queries), `gated` (writes an agent may propose), `humanAlways`
      (destructive/irreversible: revoke extensions, deactivate flows with active runs,
      delete data) — the class map lives in a config file with a documented default; changes
      to it are themselves gated
- [x] `RequestApprovalUsecase` + `DecideApprovalUsecase`: gated operations route through —
      caller receives a pending reference (and the operation **does not execute**); approve →
      the proposed action executes (or the proposed revision activates); reject → nothing
      executes; every step is a fact under one traceId (proposal → decision → outcome)
- [x] Flow activation gate: `ActivateRevision` on a `proposed` flow (epic 08) routes through
      the gate by default; first-party activation may be configured `free`; the decision
      fact records who/what proposed and who decided
- [x] Expiry: pending approvals carry a TTL (configurable); expiry appends `approval.expired`
      and the proposal becomes inert (a stale approval can never fire later)
- [x] UI surface (shell, epic 14): pending-approvals list (subject, origin, age, diff view
      for flow proposals — render the revision diff from the two flow documents), approve /
      reject actions, decision trail visible in the trace waterfall; tray/system notification
      for `critical`-class pending items (mechanical, per the principles)
- [x] `critical` interrupt path: a `critical`-priority fact can cancel a running flow
      (epic 09 `CancelRunUsecase`) — the interrupt itself is `free` (latency matters) but is
      always logged as a fact; the policy (what may interrupt what) is config, tested
- [x] Agent-origin detection: operations arriving via MCP (epic 16) or agent-authored
      revisions carry origin metadata; the gate treats them as proposals by default —
      v1 wires the mechanism with a test agent surface (script), MCP wires in for real at
      epic 16
- [x] Tests: gated op → pending fact + no execution → approve → execution + decision facts;
      reject → inert; expiry → inert; proposed-flow activation requires decision; class map
      changes gated; critical interrupt cancels a run and logs
- [x] Docs: approval semantics recorded in `docs/mcp.md` + a short section in
      `docs/flows.md`; the class map documented as the single source for "what needs a human"

## Acceptance

- A gated operation from a non-human origin produces a pending approval, executes nothing,
  and completes only after an explicit human decision — fully traceable in one waterfall.
- A proposed flow cannot fire before activation; the activation decision is a fact.
- An expired approval can never execute, even if the UI still shows it stale (server-side
  re-check on decide).
- The class map is configuration; changing behavior never requires a code edit or prompt.

## Deviations

- The approval DTO carries no operation class: criticality rides on the `approval.pending`
  fact's priority, which the notification path reads there, and the Approvals list shows
  subject, origin and age — no per-row critical tone.
- `flows.list` gained `activeRevisionId`: an agent's save has already moved the head to the
  proposal, so the diff view's "before" document is the newest active revision behind it,
  and the listing names it.
- Expiry is lazy: `approval.expired` is appended when a stale request is next read or
  decided, and decide re-checks server-side — no timer, and an expired approval can never
  execute.
