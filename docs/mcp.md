# MCP parity

A hard requirement from day one: **every functionality Anvil has is exposed through its MCP
server.** Not as an afterthought adapter — as a rule that shapes the architecture. The
consequence is that the UI and MCP are structurally identical surfaces, and agents can wire
flows, query the log, and drive the app exactly as a human does.

## The rule

> **The MCP server is a driving adapter, equal in status to the IPC surface the UI uses.
> Every driving port has an MCP surface by default.**

- UI and MCP ride the **same usecases**: `RecordEventUsecase`, `QueryEventsPort`,
  `StartFlowRunUsecase`, `InvokeCapabilityPort`, `ManageFlowPort`… The MCP server is just
  another `infrastructure/driving` adapter (`McpEndpoint`) translating JSON-RPC tool calls
  into usecase invocations — the same translation the IPC endpoints do for the renderer.
  (Precisely: both ride the usecases; the _bus_ stays for events and signals.)
- Tool schemas are **derived, never hand-written**: a capability's zod input schema becomes
  the MCP tool `inputSchema` (zod 4 → JSON Schema natively). One schema powers edges, forms,
  tools, and runtime validation — ADR-0008.
- **Parity is checkable.** A test walks the driving-port registry against the exposed tool
  list and fails on drift — a gate, in this project's culture.

## The approval gate

MCP callers include agents, and agent-authored change is treated the way Monday's principle
treated agent-authored extensions: **proposed, not executed.** The gate ships; the MCP
server that hands external agents this door arrives with epic 16. Until then the v1 agent
surface is `.scripts/test-agent.ts` — a script walking the app's database through the same
usecases the MCP server will expose, with no side door beside them.

- **Operation classes are configuration, never prompts.** A class map — `free` (reads and
  queries), `gated` (writes an agent may propose), `humanAlways` (destructive or
  irreversible) — lives in the approval config file (`ANVIL_APPROVAL_CONFIG`, default
  `<userData>/approval-config.json`) beside the proposal TTL (`approvalTtlMinutes`,
  default 60). The map is the single source for "what needs a human": changing the boundary
  is a config edit, never a code edit. An operation the map does not name fails closed to
  `gated`, and a change to the map itself is gated.
- **Routing is by class and origin.** A free operation executes; any human-originated
  operation executes; a `gated` or `humanAlways` operation from an agent becomes a pending
  proposal — the caller receives a pending reference and nothing executes. A `humanAlways`
  proposal is recorded at `critical` priority, the one shape that also fires a system
  notification.
- **Decisions are facts under one traceId.** Approve executes the frozen snapshot — a
  revision activation, a settings save, an extension revoke, a class-map write; reject
  executes nothing; proposal, decision and outcome share one traceId, so the whole
  waterfall renders in the trace view. A pending request is refused once expired or already
  decided — the server re-checks on decide, so a stale approval can never fire later even
  if a surface still shows it.
- **The human door is the Approvals view** (`extensions/approvals`): the pending queue —
  subject, origin, age, expiry — with approve and reject, and for flow proposals a
  structured diff against the document the engine runs today.
- Agent-authored flows arrive as `proposed` revisions and cannot fire until activated
  (`docs/flows.md`).

## What MCP exposes (v1 surface)

| Area         | Tools (derived from driving ports)                                 |
| ------------ | ------------------------------------------------------------------ |
| Capabilities | list capabilities (with schemas); invoke any non-gated capability  |
| Flows        | list/get revisions; save flow (→ `proposed`); run flow; cancel run |
| Log          | query facts (filters, from/to, paged); read trace waterfall        |
| Events       | emit fact (gated by type registry + approval policy)               |
| Extensions   | list; get settings; propose settings change (gated)                |
| Schedules    | list; create/modify (gated); run now                               |

## Two mounts

1. **In-process** — the app's own models. During an agent turn, the assistant extension
   hands the provider Anvil's tools; tool calls re-enter through `McpEndpoint` in-process,
   no network involved. This closes the loop: _models use the app's capabilities as tools_,
   and the same capability that a flow node invokes is the one a model calls.
2. **Localhost HTTP** — Streamable HTTP transport for external agents (Claude Code, Cursor,
   anything speaking MCP). Mounted on the same localhost listener as the webhook endpoint
   (`docs/triggers.md`), one port for the app's inbound surfaces.

## Why this is load-bearing

MCP parity is what makes Anvil a _core_ rather than an app: any external agent can drive
it, any model inside it can use it, and humans and agents walk the same doors with the same
schemas and the same approval boundaries. It also forecloses Monday's failure mode where
agent tooling (`monday.ts`) grew a private path into the database beside the app's own
ports — here there is no beside: one set of usecases, two translators, one gate.
