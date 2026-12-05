# 7. MCP parity: every driving port has an MCP surface

- Date: 2026-12-05
- Status: Accepted

## Context

The owner's hard requirement: "from the start any functionality we have should be exposed
by the MCP server of our app — so that you would be able to wire the flows easily, and
later the MCP will be provided to the models that we will use in our app." Monday shows the
failure mode when this is left implicit: its agent tooling (`monday.ts`) grew a private path
— reading `events.sqlite` directly from Node, bypassing the app's ports — and the audit
found the agent's view of history diverged from the app's (missing stopped/failed replies).

## Decision

**The MCP server is a driving adapter with parity status:**

- Every driving port (usecase) has an MCP surface **by default**: capabilities (list/invoke),
  flows (list/save/run/cancel), log (query/read trace), events (emit), extensions
  (list/configure), schedules (list/create/run).
- UI (IPC) and MCP are two translators over the **same usecases** — same registry, same
  zod validation, same approval gate. There is no back door: no surface, human or agent,
  reaches the database or the extension loader directly.
- Tool schemas are **derived** from capability/port zod schemas (zod 4 → JSON Schema),
  never hand-written (ADR-0008).
- **Parity is a CI gate**: a test walks driving ports against exposed tools and fails on
  drift.
- Sensitive operations declare `approval: required`; MCP calls to them produce
  `approval.pending` facts instead of executing. Agent-authored flows arrive as `proposed`
  revisions (ADR-0004) and cannot fire until a human activates them.
- **Two mounts**: in-process (the app's own models receive Anvil's tools during agent turns
  — models use the app's capabilities as tools) and localhost HTTP, Streamable HTTP
  transport, for external agents; the HTTP mount shares the app's single localhost listener
  with the webhook endpoint.

## Consequences

- **Positive**: agents can wire flows, query history, and drive the app exactly as a human
  does — the "core for anything" promise extends to autonomous use from day one.
- **Positive**: parity-by-construction prevents Monday's private-path drift; the gate makes
  divergence a build failure, not an audit finding.
- **Positive**: in-process mount means the model-facing tool surface and the human-facing
  surface cannot diverge in behavior, only in permissions.
- **Negative**: every new usecase must consider its MCP exposure and approval class —
  deliberate friction, which is the point.
- **Negative**: agent write access to flows/settings requires the approval machinery to be
  built early (it cannot be deferred to "when agents matter"); accepted as v1 scope.

## Alternatives considered

- **MCP as a later add-on adapter** — rejected: retro-fitting parity means auditing every
  port twice, and Monday proves the private paths appear first and stay.
- **A restricted agent API** (a hand-picked subset of tools) — rejected: subset curation
  rots and silently breaks agents; parity plus the approval gate gives safety without
  amputation. The gate, not a smaller API, is the control.
- **Hand-written tool schemas** — rejected: duplicate source of truth; drifts from the
  runtime schemas that validate invocations (the exact disease ADR-0008 exists to cure).
- **External n8n/agent framework as the MCP bridge** — rejected: second runtime, license
  constraints, and it would own the wiring Anvil is supposed to own.
