# MCP parity

A hard requirement from day one: **every functionality Anvil has is exposed through its MCP
server.** Not as an afterthought adapter — as a rule that shapes the architecture. The
consequence is that the UI and MCP are structurally identical surfaces, and agents can wire
flows, query the log, and drive the app exactly as a human does.

## The rule

> **The MCP server is a driving adapter, equal in status to the IPC surface the UI uses.
> Every driving port has an MCP surface by default.**

- UI and MCP ride the **same usecases**: `RecordEventPort`, `ListFactsPort`,
  `StartFlowRunPort`, `InvokeCapabilityPort`, `SaveFlowPort`… The MCP server is just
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
treated agent-authored extensions: **proposed, not executed.** The gate and the server ship
together: a gated tool hands back a pending-approval reference instead of executing, and
the frozen action runs only when the decision arrives — through `approvals.decide` or the
Approvals view.

- **Operation classes are configuration, never prompts.** A class map — `free` (reads and
  queries), `gated` (writes an agent may propose), `humanAlways` (destructive or
  irreversible) — lives in the approval config file (`ANVIL_APPROVAL_CONFIG`, default
  `<userData>/approval-config.json`). How long a proposal waits is not in that file: it is
  the app preference `approvalExpiryMinutes` (default 60, at most a year, or never), set in Settings →
  Approvals. The map is the single source for "what needs a human": changing the boundary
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
- **The decision is the routing.** The frozen action executes under human authority
  whatever the decider was — re-routing it with the decider's origin would make the gate
  propose again, an approval of an approval that never executes; `decidedBy` stays an
  attribution on the facts. The `approvals.decide` door is edge-routed like any operation:
  `approval.decide` fails closed in the class map, so by default only a human decides and
  an agent's decision is refused (`agentDecisionNotPermitted`). Freeing it is a config
  edit — then an agent's decision completes the loop.
- **The human door is the Approvals view** (`extensions/approvals`): the pending queue —
  subject, origin, age, expiry — with approve and reject, and for flow proposals a
  structured diff against the document the engine runs today. A preferences proposal lists
  the fields it would change, as Settings words them; the approval DTO carries them as
  `preferenceChanges`, the one part of a payload snapshot that crosses the wire.
- Agent-authored flows arrive as `proposed` revisions and cannot fire until activated
  (`docs/flows.md`).

## What MCP exposes (v1 surface)

Nineteen tools — every one a translation of a driving port. The parity gate (`DRIVING_PORTS`
walked against the catalog, `McpParity.ts`) fails the build when a port has neither a tool
nor a reviewed allowlist entry.

| Area         | Tools                                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------- |
| Capabilities | `capabilities.list` (with JSON Schemas); `capabilities.invoke` (only what declares no permissions)              |
| Flows        | `flows.list`; `flows.getRevision`; `flows.save` (lands `proposed`, author `agent`); `flows.run`; `flows.cancel` |
| Log          | `log.query` (filters, paging); `log.getTrace` (the waterfall)                                                   |
| Events       | `events.emit` — the type and source registries govern; a rejection is itself a fact                             |
| Extensions   | `extensions.list`; `extensions.getSettings` (values + JSON Schema); `extensions.saveSettings` (gated → pending) |
| App          | `app.getPreferences`; `app.savePreferences` (gated → an agent's change is proposed and waits for a human)       |
| Schedules    | `schedules.list`; `schedules.runNow`                                                                            |
| Approvals    | `approvals.list` (the pending queue); `approvals.decide` (edge-routed)                                          |

## Two mounts

1. **In-process** — `createInProcessSession(agentId)`: a linked transport pair, the server
   side carrying the agent origin, no network involved. The assistant extension (epic 18)
   hands these tools to providers during agent turns; tool calls re-enter through
   `McpEndpoint` → the same usecases. This closes the loop: _models use the app's
   capabilities as tools_, and the same capability that a flow node invokes is the one a
   model calls.
2. **Localhost HTTP** — `mount(listener)`, path `/mcp`: Streamable HTTP transport for
   external agents (Claude Code, Cursor, anything speaking MCP) on the same localhost
   listener as the webhook endpoint (`docs/triggers.md`) — one port for the app's inbound
   surfaces. The client's `clientInfo.name` becomes the agent identity stamped into every
   fact and proposal.

## Auth posture

The bind is loopback-only (`127.0.0.1`), and the documented default for `/mcp` is **no
token**: anything on this machine may connect. An operator who wants a lock sets
`ANVIL_MCP_TOKEN`; the mount then demands `Authorization: Bearer <token>` and refuses the
rest with 401. The token gates the door, not the operations — what an agent may execute is
the class map's decision, whatever its origin. `.mcp.json.example` at the repository root
is the committed client config: point an MCP client at `http://127.0.0.1:43117/mcp`.

The address follows the listener port. The port is the `listenerPort` app preference, set in
Settings → Listener and MCP, which shows the live address with a copy button and moves the
listener without a restart (ADR-0014); `ANVIL_WEBHOOK_PORT`, when set, wins over the
preference. A port that cannot be bound never fails the start: the listener stays on the old
port, or stays stopped, and the window says so. The status behind that (`system.status`,
pushed as `system.statusChanged`) is a window-only channel, not a usecase, so it adds no
driving port and parity is unaffected: an MCP client that can call is already connected.

## The allowlist policy

`MCP_PARITY_ALLOWLIST` names the driving ports that deliberately have no tool, each with
its reason: human decisions and repair surfaces (`activateRevision`, `revertToRevision`,
`deactivateFlow`, `revokeExtension`, the extension trust verbs), a surface owned elsewhere
(`revalidateExtension` — the watcher), and the gate itself (`requestApproval` — agents
propose through gated tools, never through the gate's own door). The list is reviewed, not
a dump: an entry whose port has since gained a tool fails the gate, so it cannot rot.

## Why this is load-bearing

MCP parity is what makes Anvil a _core_ rather than an app: any external agent can drive
it, any model inside it can use it, and humans and agents walk the same doors with the same
schemas and the same approval boundaries. It also forecloses Monday's failure mode where
agent tooling (`monday.ts`) grew a private path into the database beside the app's own
ports — here there is no beside: one set of usecases, two translators, one gate.
