# Epic 16 — MCP server & parity

**Phase**: D — surfaces
**Depends on**: 07–12, 15
**Delivers**: agent access, working in full and complete by rule: `McpEndpoint` exposes
every driving port as MCP tools with schemas derived from the same zod definitions; the
parity CI gate fails on drift; sensitive operations route through the approval gate (epic
15); two mounts — in-process (the app's own models) and localhost HTTP (external agents) on
the shared listener. From this epic, an external agent can drive Anvil exactly as a human
does. Doc: `docs/mcp.md`. ADR: 0007.

## Tasks

- [x] `McpEndpoint` (infrastructure/driving) built on `@modelcontextprotocol/sdk`: tool
      registry derived from driving ports — **hand-written tool schemas are forbidden**;
      each tool's `inputSchema` = `z.toJSONSchema()` of the port/usecase input schema
      (ADR-0008), description from the port's documented contract
- [x] v1 tool surface (from `docs/mcp.md`): capabilities (list with schemas / invoke);
      flows (list / get revision / save → proposed / run / cancel); log (query with filters + paging / get trace); events (emit — gated by type registry + class map); extensions
      (list / get settings / propose settings change); schedules (list / create-modify /
      run now); approvals (list pending / decide)
- [x] Approval integration: tools whose operation class is `gated`/`humanAlways` (epic 15
      config) return a pending-approval reference instead of executing; `approval.decide`
      tool lets a human-authorized agent complete the loop only where the class map allows
- [x] Origin metadata: MCP calls carry the agent identity (client info + optional token);
      facts record origin; agent-authored flow saves land `proposed` (epics 08/15)
- [x] Mount 1 — in-process: the server instance is available to capabilities without
      network (the assistant extension, epic 18, hands these tools to providers during agent
      turns); tool calls re-enter `McpEndpoint` → same usecases
- [x] Mount 2 — localhost HTTP: Streamable HTTP transport on the **shared** listener
      (epic 11's `HttpListener`, path `/mcp`); one port for webhooks + MCP; binding and
      origin policy documented
- [x] **Parity gate** (CI): a test walks the driving-port registry (every usecase port
      exposed to IPC in epic 14) against the MCP tool list — a port without a tool fails
      the build unless explicitly listed in a `parity-allowlist` file with a reason
      (reads like `system.now` debug-only); the allowlist is reviewed, not a dump
- [x] Schema-parity gate: every capability input schema + port schema converts to valid
      JSON Schema (the form renderer and MCP consume the same conversion; failures surface
      here, not in an agent's hands)
- [x] Auth posture for HTTP mount: localhost-only bind; optional bearer token via settings
      for non-local agents (documented default: none on loopback); decision recorded
- [x] Integration tests: tool call → usecase → facts (log query, capability invoke, flow
      save→proposed→run); gated tool returns pending, decides after approval; parity gate
      fails when a port is deliberately hidden; in-process mount callable without network
- [x] External-agent smoke: a script (or Claude Code / any MCP client config committed as
      `.mcp.json` example) connects over HTTP, lists tools, queries the log, saves a
      proposed flow — recorded as an e2e-style journey
- [x] Docs: `docs/mcp.md` — mark implemented surface; record the auth posture and the
      allowlist policy

## Acceptance

- An external MCP client lists ~20 tools, queries the seeded log, and saves a flow that
  arrives `proposed` and cannot fire until approved — the full agent loop, proven.
- Hiding any driving port from the tools fails the parity gate (test the test).
- The in-process mount serves the app's own models with the identical tool surface.
- Webhooks and MCP share one listener; one port, documented.

## Deviations

- **Tool input schemas.** Ports declare plain TypeScript inputs, not zod. Where an IPC
  channel exists the tool reuses the channel's request schema; otherwise `McpToolCatalog`
  defines new zod against the canonical schemas (`flowSchema`). JSON Schema is always
  derived (`z.toJSONSchema`), so ADR-0008 holds — nothing hand-written reaches the wire.
- **`events.emit` gating.** The task said "type registry + class map"; the class map does
  not govern fact emission. The type and source registries do, and a rejection is itself a
  recorded fact (`log.typeRejected`).
- **Schedules.** Only `schedules.list` and `schedules.runNow` exist as tools: the composed
  surface has no schedule-authoring port yet, and the parity gate binds tools to the ports
  that do exist.
- **`approvals.decide` refusal.** The edge route refuses with `agentDecisionNotPermitted` —
  one reason for "the class map has not freed this door" — and the decision executes the
  frozen action under human authority whatever the decider: the decision is the routing.
  An epic-15 test asserting decider-origin propagation described a dead path (no caller
  passed `decidedBy`) and the re-proposal hole it hid; it now asserts the attribution stays
  on the facts.
- **In-process identity.** `createInProcessSession(agentId)` takes the agent identity as an
  explicit parameter — the app's own models have a name; the HTTP mount derives it from the
  client's `clientInfo.name`.
- **External-agent smoke.** Recorded as int-tier journeys over a real socket
  (`McpEndpoint.int.test.ts`, the http-mount describes): connect, list, emit, save
  proposed, a run that cannot fire. Playwright drives UI surfaces; an MCP client is not
  one, and the awaiting-backend gate stays red.
- **Auth token source.** `ANVIL_MCP_TOKEN` environment variable, not a settings UI: the
  token gates a developer-run process, and the settings store is the app's own data — a
  token there would be readable by every loaded extension.
