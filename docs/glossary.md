# Glossary

The nouns of Anvil, pinned. If two docs or two implementations use different words for one
thing, this file is the arbiter — naming drift is what broke Monday. Class/file naming
follows the project mold (`<Noun>Port`, `<Verb><Object>Usecase`, driving adapters
`Endpoint`/`Consumer`, driven adapters `<Technology><Noun>`); this file pins _concepts_, the
mold pins _identifiers_ — the full mold and its review checklist: `docs/naming.md`.

## Core nouns

| Term                 | Definition                                                                                                                                                                                                        | Doc          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| **Anvil**            | The whole system: a local, domain-agnostic desktop core. The core knows only the nouns below — never "chat", "model", or "agent"                                                                                  | README       |
| **Core**             | The engines (log, flow, extension) plus shell, running in the Electron main process. Everything above it is extensions                                                                                            | architecture |
| **Extension**        | A package: manifest + capabilities + views + optional shipped flows. There are no extension kinds                                                                                                                 | capabilities |
| **Capability**       | The universal callable unit: a typed function (zod input/output, permissions, blackboard access) registered by id in the registry. Flows, views, and MCP tools all invoke capabilities — nothing else is callable | capabilities |
| **View**             | A React component contributed by an extension; the shell renders it in the fixed frame, as a surface or an inspector view, by its `region`                                                                        | ui-shell     |
| **Surface**          | A `workspace`-region view: one tab in the strip under the header, filling the sidebar, content and footer slots while it is active. Product work happens on surfaces                                              | ui-shell     |
| **Inspector**        | The drawer that slides over the content, off by default (`⌥⌘I`); it holds the `inspector`-region views, the engine's log, approvals and flows, and the read-only extension registry                               | ui-shell     |
| **Settings section** | A settings page an extension contributes through `contributions.settings`; the shell renders the bundled component, or the generic schema form when it ships none                                                 | ui-shell     |
| **Flow**             | A data document: trigger + nodes + edges. Executed by the flow engine; edited by the designer; versioned as revisions                                                                                             | flows        |
| **Trigger**          | The flow's entry condition: `event`, `http`, `cron`, `once`, or `manual`. Triggers are fed by driving adapters; a trigger is never a separate subsystem                                                           | triggers     |
| **Run**              | One execution of a flow: a `traceId`, start/terminal facts, per-node facts. Cancellable via `AbortSignal`                                                                                                         | flows        |
| **Node**             | One step in a flow: a capability id (fixed or dynamically bound), params, declared `provides`/`consumes`                                                                                                          | flows        |
| **Blackboard**       | A run's data object: lazily resolved, cacheable getters (`provide`/`use`) plus ephemeral state; durable effects go through facts                                                                                  | capabilities |

## Data nouns

| Term               | Definition                                                                                                                                                                                                                                                                          | Doc        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **Fact**           | A durable event appended to the log: ULID + `seq` + time + namespaced `type` + `source` + trace fields + payload. Queryable, replayable, immutable                                                                                                                                  | event-log  |
| **Signal**         | An ephemeral bus message; never logged. Stream chunks and live coordination only                                                                                                                                                                                                    | event-log  |
| **Event**          | Informal umbrella for a message on the bus (fact or signal). In precise contexts use _fact_ or _signal_; the log stores facts                                                                                                                                                       | event-log  |
| **Log**            | The append-only fact store — the single source of truth. "The log is truth, context is ephemeral"                                                                                                                                                                                   | event-log  |
| **Source**         | A registered identity that appends facts (a person, a bridge, a flow, the scheduler). Unregistered sources are rejected — with a rejection fact                                                                                                                                     | event-log  |
| **Type registry**  | The declared set of fact types (description + default priority + optional payload schema). Unknown types are rejected — with a rejection fact                                                                                                                                       | event-log  |
| **Rejection**      | The fact appended when a write fails validation (unknown type/source, bad payload, unpermitted effect). Nothing is dropped silently                                                                                                                                                 | event-log  |
| **Projection**     | A pure fold over facts deriving state (inbox, active model, waterfall). One registered definition per concept; advanced incrementally from `lastSeq`                                                                                                                                | event-log  |
| **Checkpoint**     | A projection's remembered position: `(name, lastSeq, state)` in `projection_checkpoints`; written once per fold pass                                                                                                                                                                | event-log  |
| **Revision**       | An immutable, content-addressed (SHA-256) version of a flow document. Append-only; rollback writes a new head; status `active` or `proposed`                                                                                                                                        | flows      |
| **Stream**         | A registry entry keyed by `streamId`: start fact, chunk signals, one terminal fact (completed/aborted/failed), buffered for late attachers                                                                                                                                          | streaming  |
| **View feed**      | Data a capability pushes to its own extension's open views under a key, with `ctx.feedViews`; a signal, never logged. The gate stamps the extension id, and a view reads it with `useViewFeed` (ADR-0017)                                                                           | ui-shell   |
| **App preference** | One of the user's choices for the app itself (theme, opening surface, open at login, start minimized, keep running, approval prompt and expiry, listener port), stored by the core and changed through settings or MCP; each change is an `app.preferences.changed` fact (ADR-0014) | ui-shell   |
| **System status**  | Where the listener stands, derived from the live process and never logged as a fact: its state, the port it bound, the port asked for, whether the environment fixed it, and the MCP address. The window reads it over `system.status` and follows `system.statusChanged`           | ui-shell   |
| **Settings**       | Per-extension option values, validated against the extension's zod schema on every read; rendered by the schema→form engine                                                                                                                                                         | ui-shell   |
| **Server entry**   | One external MCP server registered in the mcp-client settings: name, transport, credentials, an enabled flag and a trust class. The entry is the only authority on what its server may do                                                                                           | mcp-client |
| **Trust class**    | The mcp-client configuration on a server entry: a `free` server's calls run inside the turn, a `gated` server's become pending approvals. Configuration, not the gate's operation class — the two never decide for each other                                                       | mcp-client |
| **Routing table**  | What `mcp.toolDefinitions` answers beside the definitions: every tool name mapped back to its server, its tool and its trust class. Flow data a call routes by, never a decision — the saved server entry decides                                                                   | mcp-client |

## Product nouns

| Term            | Definition                                                                                                                                                                                                                                    | Doc             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **Session**     | A conversation between a person and the assistant, kept as a sequence of `session.*` facts in the log; the list and the history fold from the log, and no store stands beside it (ADR-0018)                                                   | chat-extensions |
| **Turn**        | One prompt and the reply it drew, recorded as `session.prompt.submitted` plus one terminal `session.reply.*` fact; the folded unit the history shows is an _exchange_ (`e-…`)                                                                 | chat-extensions |
| **ContextPlan** | The messages a turn sends to the model, with their token estimate: `context.build` returns it to the provider, `context.describe` answers the same plan as layers, meter and attachments. The estimate is four characters to a token, shared. | chat-extensions |
| **Tool hop**    | The words a model spoke mid-turn with the calls it ended with, and the results under them — the recursive unit an exchange holds until the turn ends                                                                                          | mcp-client      |
| **Tool loop**   | The mechanism by which a turn re-sends itself: the reply ends with calls, facts record them, the router runs or proposes them, the results append, and the conversation goes back to the model until it stops calling (ADR-0020)              | mcp-client      |

## Boundary nouns

| Term                   | Definition                                                                                                                                                                                                | Doc          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| **Driving adapter**    | Anything that gets things into the system: `WebhookEndpoint`, `FactConsumer`, `ScheduleConsumer`, `IpcEndpoint`, `McpEndpoint`. Triggers are driving adapters                                             | architecture |
| **Driven adapter**     | Anything the core calls out to: `SqliteEventLog`, `SqliteFlowStore`, `ExtensionLoader`, `NodeCronScheduler`, `HttpListener`                                                                               | architecture |
| **Manifest**           | An extension's declared contract: id, api version, capabilities, views, settings sections, shipped flows. The whole extension taxonomy is the manifest                                                    | capabilities |
| **Port**               | A typed interface declared in the application layer; a driven adapter implements it. The only way infrastructure is reached                                                                               | architecture |
| **SDK**                | `packages/sdk` — the only surface extensions may import: `defineExtension`, `defineCapability`, blackboard types, fact/signal helpers, stream handles. Message-passing shaped and versioned (`api: "^1"`) | capabilities |
| **MCP parity**         | The rule that every driving port has an MCP surface by default; UI and MCP are two translators over the same usecases                                                                                     | mcp          |
| **Approval gate**      | The boundary for sensitive or agent-originated operations: calls produce `approval.pending` facts instead of executing; humans approve; decisions are facts                                               | mcp          |
| **Proposed**           | Status of an agent-authored flow revision: registered nowhere, fires nothing, waits for human activation                                                                                                  | flows        |
| **Operation class**    | The gate's verdict on one operation: `free` executes, `gated` an agent may propose, `humanAlways` is destructive — the config map is the single source for what needs a human                             | mcp          |
| **Critical interrupt** | A `critical` fact the interrupt policy names cancels the live runs the policy admits; the interrupt is free but always logged as `flow.run.cancelled`                                                     | flows        |

## Testing nouns

| Term             | Definition                                                                                                                                                                     | Doc          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| **Journey**      | A task-shaped e2e spec: one spec drives the built app through what a person does, end to end, and asserts what the person sees — the handoffs between feature gates, not gates | e2e-journeys |
| **Coverage map** | `docs/e2e-journeys.md`: the main journeys, what carries each, and the gaps — the board for e2e work                                                                            | e2e-journeys |

## Usage notes

- Say **fact** for anything durable, **signal** for anything ephemeral. If you're unsure
  which you mean, you're designing something — write it down before building it.
- "Provider", "agent", "chat", "memory" are **not** Anvil nouns. They are extensions built
  from capabilities. If a doc starts using one as a core concept, the doc is wrong.
- A **capability** is callable; a **flow** is orchestratable; a **trigger** is matchable.
  These three verbs cover every interaction in the system.
