# Architecture

The structural doc: how the pieces map onto hexagonal layers, what lives where, and how a
request travels through the system. Decisions behind this shape are recorded in
`.specs/adr/0002` (hexagonal, domain-agnostic core) and `.specs/adr/0006` (unified trigger model).

## The one mapping

> **Triggers are driving adapters, flows are the application layer and domain,
> capabilities are the implementations.**

Everything in Anvil is one of three things:

1. **Driving adapters** — everything that gets things _into_ the system: the HTTP listener
   (webhooks), the scheduler (cron/once), the event bus consumer (fact subscriptions), the
   IPC surface (renderer UI), the MCP server (external and in-app agents). Each one matches
   an input against an active flow's trigger (or a direct capability request) and starts a
   run or an invocation.
2. **Application layer + domain** — the flow engine and the event log. Flows are data
   (domain types: `Flow`, `Trigger`, `Node`, `Edge`); execution is a usecase
   (`StartFlowRunUsecase`); the log is the only durable store (`EventLogPort`).
3. **Capabilities** — typed functions registered by extensions. The flow engine invokes them
   as nodes; views and MCP tools invoke them directly. They are the only callable unit in
   the system.

## Layers

```
domain/            Event (fact shape), Flow, Trigger, Capability (contract types),
                   Source, Revision, Stream — plain types and invariants, no I/O
application/
  ports/
    usecases/      RECORDING: RecordEventPort, QueryEventsPort, StartFlowRunPort,
                   InvokeCapabilityPort, ManageFlowPort, ManageExtensionPort
    adapters/      DRIVEN: EventLogPort, FlowStorePort, ExtensionRegistryPort,
                   SchedulerPort, CapabilityRegistryPort
  usecases/        one business operation each, e.g. StartFlowRunUsecase,
                   RecordEventUsecase (validates against registries, appends, dispatches)
  services/        shared logic: TriggerMatcher, RunTracer, Blackboard
infrastructure/
  driving/         WebhookEndpoint (HTTP listener), FactConsumer (bus subscription),
                   ScheduleConsumer (scheduler → runs), IpcEndpoint (renderer),
                   McpEndpoint (MCP server)
  driven/          SqliteEventLog, SqliteFlowStore, ExtensionLoader (hash-pinned),
                   NodeCronScheduler, HttpListener
  dtos/            boundary schemas (zod), generated from the same schemas as MCP tools
```

Dependencies point inward and nothing imports outward. ADR-0002 names the direction;
the lint gate that enforces it and its current deferral are recorded in ADR-0010.

## Packages

pnpm workspaces; the SDK is the only surface extensions may import:

```
packages/core      the hexagon above; runs in the Electron main process
packages/sdk       public extension API: defineCapability, defineView, blackboard types,
                   fact/signal helpers, stream handles — message-passing shaped, versioned
packages/ui        design system: tokens (three layers), components, schema→form renderer,
                   log explorer components
src/               Electron shell (workspace root package): main, preload, renderer (React)
extensions/        first-party: approvals, assistant, chat, context, flow-designer (canvas),
                   log-explorer, omlx-provider, sensors
```

The composition root follows the standard three-way split: `composedDriven.ts`,
`composedUsecases.ts`, `composedDriving.ts`, wired in `index.ts`.

## The engines

Three engines share one database and one bus:

- **Event log** (`docs/event-log.md`) — append-only facts; the source of truth; every other
  store derives from it or sits beside it (flow revisions are configuration, not facts).
- **Flow engine** (`docs/flows.md`, `docs/triggers.md`) — matches triggers, executes runs,
  traces them into the log under one `traceId`.
- **Extension engine** (`docs/capabilities.md`) — loads, approves, registers extensions and
  their capabilities; hosts their views and shipped flows.

Cross-cutting: **streaming** (`docs/streaming.md`) for high-volume ephemeral content,
**MCP parity** (`docs/mcp.md`) exposing the same usecases to agents, **shell/views**
(`docs/ui-shell.md`) for the human surface.

```
        outside world                core (Electron main)               inside the app
  ┌──────────────────┐      ┌───────────────────────────────────┐      ┌───────────────┐
  │ HTTP listener    │─push─▶│ FactConsumer ─┐                   │      │ views (React)│
  │ scheduler        │─tick─▶│ ScheduleConsumer ─┤  TriggerMatcher │      │  ▲ calls     │
  │ MCP endpoint     │─call─▶│ IpcEndpoint ─┤    → StartFlowRun ─┼─run──▶│  capabilities│
  │ (external agent) │       │              │    → InvokeCapability │     │  (extensions)│
  └──────────────────┘      │              │                   │      │  ▲ emits      │
                            │   Event log (SQLite) ◀── facts ──┼──────┼──┘            │
                            │   Flow store (revisions)          │      │  signals ────▶│ (stream chunks)
                            │   Bus: facts + signals            │      └───────────────┘
                            └───────────────────────────────────┘
```

## Walkthrough: one chat turn

1. User types in the chat view → the view records a fact `chat.prompt` (via IPC →
   `RecordEventUsecase`) carrying `{ text, threadId, modelRef }` under a fresh `traceId`.
2. `FactConsumer` (driving) matches it against active flows: flow `agent.turn` has
   `trigger: { kind: "event", type: "chat.prompt" }` → `StartFlowRunUsecase` begins a run
   **under the prompt's trace**: one turn is one trace, and its waterfall is the turn.
3. Nodes execute in order: `session.info` (provides `session` on the blackboard) →
   `context.build` (shapes the plan from the session and the selected profile) → the bound
   provider node → `reply.complete`. The provider node is **dynamically bound**: its
   capability id is resolved at runtime from `modelRef`, the capability id the selected
   profile carries — no wiring names a provider.
4. The provider capability opens a stream (the registry records `stream.started` on the run's
   trace), pushes chunks as signals on `stream:<id>`, and the chat extension renders them live:
   its turn store attaches through the IPC bridge (`streams.attach`) and keeps the attachment
   while the turn is open, so the stream and its stop button survive switching surfaces.
5. On completion the provider closes the stream (`stream.completed` carries the text) and
   `reply.complete` appends `reply.completed` to the log; the turn's facts close the trace.
   The exchange stays bounded: two stream facts per turn, never one per chunk.

The same mechanics serve a temperature sensor (HTTP trigger → flow → notify capability) and
a cron job (schedule trigger → condition node → capabilities). One system, no special cases.
