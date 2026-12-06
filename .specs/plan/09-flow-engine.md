# Epic 09 — Flow engine

**Phase**: C — flows
**Depends on**: 05, 07, 08
**Delivers**: execution, working in full: `StartFlowRunUsecase` runs a flow revision —
graph validation, node invocation through the capability registry, edge delivery, blackboard,
dynamic binding, run facts forming a waterfall, cancellation, and the two triggers that need
no new infrastructure: **manual** and **event**. Webhooks and schedules plug in later
(epics 11–12) through the same matcher. Doc: `docs/flows.md`, `docs/triggers.md`. ADR: 0006.

## Tasks

- [x] Domain: `FlowRun` (runId, traceId, flowId, revisionId, status, startedAt), node-run
      facts (`node.started`, `node.finished`, `node.failed` with capability id + timing),
      terminal facts (`flow.run.completed` / `failed` / `cancelled`)
- [x] `TriggerMatcher` (application/services): given an incoming message (fact or manual
      invocation), find active flows whose `event` trigger matches (type pattern + optional
      payload filter); multiple matches all start (fan-out is by fact emission, per ADR-0006);
      `http`/`cron` matchers slot in behind the same interface (epics 11/12)
- [x] `StartFlowRunUsecase`: resolve active head revision → **graph validation before
      execution** (edges reference nodes; provides/consumes resolvable; binding expressions
      well-formed; capability ids registered) → open run (fresh traceId,
      `flow.run.started { flowId, revisionId }`) → execute
- [x] Execution: topological order respecting edges; each node: validate input against the
      capability's schema → invoke via `InvokeCapabilityUsecase` (epic 07, so validation +
      permission facts are shared) → validate output → deliver along edges → next; node facts
      bracket every invocation
- [x] Blackboard per run: one `CallContext` tree rooted at the run — `provide`/`use` shared
      across nodes (epic 07 semantics); run scope ends with the run
- [x] **Dynamic binding**: node `binding` expression (e.g. `$input.modelRef`, `$fact.source`)
      resolved against the node's incoming data at run time → capability id looked up in the
      registry; unresolvable binding → `node.failed` fact + run failure (never a silent
      fallback)
- [x] Edge data rules: an edge delivers the producing node's output (or a named field of
      it); a node with no inbound edge receives `params` only; typed edge check at runtime
      mirrors the designer's design-time check (same schema comparison helper — shared with
      epic 17)
- [x] Cancellation: run holds an `AbortSignal`; `CancelRunUsecase(runId, reason)` → signal
      fires → capability observes → run closes as `flow.run.cancelled` with last completed
      node recorded; `critical`-priority interrupt path defined (epic 15 wires the trigger)
- [x] Error policy: node failure fails the run by default; `onError: "retry" | "error-edge"`
      declared per node (retry: bounded attempts with backoff; error-edge: route to a
      declared alternative node) — v1 ships retry + fail; error edges parsed and validated
      but executable in a follow-up if scope bites
- [x] `FactConsumer` (infrastructure/driving): subscribes to the bus (epic 05), feeds the
      matcher, starts runs — event triggers live from this epic
- [x] Manual invocation: `StartFlowRunUsecase` callable directly (no trigger) — the surface
      epic 14 (Run now) and epic 16 (MCP `flow.run`) will use
- [x] Tests: linear flow; branching flow (one fact → two nodes); fan-out (one fact → two
      flows); dynamic binding (two capabilities behind one `$input.modelRef` node);
      blackboard sharing across nodes; validation failure before any node runs; cancellation
      mid-run with facts; retry policy; 1k-node-chain performance smoke (bounded memory)
- [x] Waterfall query: `query({traceId})` (epic 04) renders a complete run timeline —
      integration test asserts every run fact lands under one traceId
- [x] Docs: `docs/flows.md` + `docs/triggers.md` — mark event/manual as live, http/cron as
      pending epics 11/12

## Acceptance

- A seeded flow (manual trigger, three nodes using `system.echo`/`system.now`) runs
  end-to-end and its trace renders as a waterfall from log facts alone.
- A flow with a dangling edge or unknown capability fails **before** the first node runs,
  with a fact.
- Dynamic binding: the same flow document invokes two different capabilities based on
  payload — the multi-provider mechanism, proven.
- Cancellation mid-run leaves `flow.run.cancelled` with the partial progress; no hang.

## Deviations

- Runtime edge typing is the capability gate's input validation: the gate validates the
  delivered value against the target capability's schema, which is strictly stronger than
  comparing schemas; the "same schema comparison helper shared with epic 17" is deferred
  until the designer actually needs it.
- Cycles are rejected at save time (`FlowGraphService.findProblem`) and fail at run time —
  the plan did not list cycles, but a graph with no dependency order cannot execute.
- The run opens (`flow.run.started`) before graph validation, so a graph that cannot run
  fails as `flow.run.failed` under a started run and the waterfall carries the failure.
- `StartFlowRunInput` carries no traceId: a run owns a fresh trace; linking the caller's
  trace (`parentSpanId`) is deferred to the surface epics (14, 16).
- `flow.run.started` carries `runId` besides `{ flowId, revisionId }` (ADR-0004's literal
  shape): a run must be identifiable from the log to be cancelled from there.
- Node invocations grant no permissions in v1 (`grantedPermissions: []`); a flow-level
  grant story is not planned yet.
- `onError: "errorEdge"` is parsed and validated but not executable in v1: such a node fails
  with an explicit message (the plan allowed the follow-up).
- Retry covers the capability invocation only; an unresolvable binding fails at once, since
  retrying a deterministic failure changes nothing.
- Cancellation is observed at node boundaries: a node that fails as a cancellation arrives
  still fails the run — the recorded outcome wins over the best-effort cancel.
- The 1k-node smoke asserts completion time and fact counts; a memory bound is not asserted
  (GC noise) — a run's only state is its outputs map and its fact stream, both proportional
  to the graph.
