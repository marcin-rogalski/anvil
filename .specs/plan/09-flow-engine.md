# Epic 09 — Flow engine

**Phase**: C — flows
**Depends on**: 05, 07, 08
**Delivers**: execution, working in full: `StartFlowRunUsecase` runs a flow revision —
graph validation, node invocation through the capability registry, edge delivery, blackboard,
dynamic binding, run facts forming a waterfall, cancellation, and the two triggers that need
no new infrastructure: **manual** and **event**. Webhooks and schedules plug in later
(epics 11–12) through the same matcher. Doc: `docs/flows.md`, `docs/triggers.md`. ADR: 0006.

## Tasks

- [ ] Domain: `FlowRun` (runId, traceId, flowId, revisionId, status, startedAt), node-run
      facts (`node.started`, `node.finished`, `node.failed` with capability id + timing),
      terminal facts (`flow.run.completed` / `failed` / `cancelled`)
- [ ] `TriggerMatcher` (application/services): given an incoming message (fact or manual
      invocation), find active flows whose `event` trigger matches (type pattern + optional
      payload filter); multiple matches all start (fan-out is by fact emission, per ADR-0006);
      `http`/`cron` matchers slot in behind the same interface (epics 11/12)
- [ ] `StartFlowRunUsecase`: resolve active head revision → **graph validation before
      execution** (edges reference nodes; provides/consumes resolvable; binding expressions
      well-formed; capability ids registered) → open run (fresh traceId,
      `flow.run.started { flowId, revisionId }`) → execute
- [ ] Execution: topological order respecting edges; each node: validate input against the
      capability's schema → invoke via `InvokeCapabilityUsecase` (epic 07, so validation +
      permission facts are shared) → validate output → deliver along edges → next; node facts
      bracket every invocation
- [ ] Blackboard per run: one `CallContext` tree rooted at the run — `provide`/`use` shared
      across nodes (epic 07 semantics); run scope ends with the run
- [ ] **Dynamic binding**: node `binding` expression (e.g. `$input.modelRef`, `$fact.source`)
      resolved against the node's incoming data at run time → capability id looked up in the
      registry; unresolvable binding → `node.failed` fact + run failure (never a silent
      fallback)
- [ ] Edge data rules: an edge delivers the producing node's output (or a named field of
      it); a node with no inbound edge receives `params` only; typed edge check at runtime
      mirrors the designer's design-time check (same schema comparison helper — shared with
      epic 17)
- [ ] Cancellation: run holds an `AbortSignal`; `CancelRunUsecase(runId, reason)` → signal
      fires → capability observes → run closes as `flow.run.cancelled` with last completed
      node recorded; `critical`-priority interrupt path defined (epic 15 wires the trigger)
- [ ] Error policy: node failure fails the run by default; `onError: "retry" | "error-edge"`
      declared per node (retry: bounded attempts with backoff; error-edge: route to a
      declared alternative node) — v1 ships retry + fail; error edges parsed and validated
      but executable in a follow-up if scope bites
- [ ] `FactConsumer` (infrastructure/driving): subscribes to the bus (epic 05), feeds the
      matcher, starts runs — event triggers live from this epic
- [ ] Manual invocation: `StartFlowRunUsecase` callable directly (no trigger) — the surface
      epic 14 (Run now) and epic 16 (MCP `flow.run`) will use
- [ ] Tests: linear flow; branching flow (one fact → two nodes); fan-out (one fact → two
      flows); dynamic binding (two capabilities behind one `$input.modelRef` node);
      blackboard sharing across nodes; validation failure before any node runs; cancellation
      mid-run with facts; retry policy; 1k-node-chain performance smoke (bounded memory)
- [ ] Waterfall query: `getTrace(traceId)` (epic 04) renders a complete run timeline —
      integration test asserts every run fact lands under one traceId
- [ ] Docs: `docs/flows.md` + `docs/triggers.md` — mark event/manual as live, http/cron as
      pending epics 11/12

## Acceptance

- A seeded flow (manual trigger, three nodes using `system.echo`/`system.now`) runs
  end-to-end and its trace renders as a waterfall from log facts alone.
- A flow with a dangling edge or unknown capability fails **before** the first node runs,
  with a fact.
- Dynamic binding: the same flow document invokes two different capabilities based on
  payload — the multi-provider mechanism, proven.
- Cancellation mid-run leaves `flow.run.cancelled` with the partial progress; no hang.
