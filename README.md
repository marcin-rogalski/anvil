# Anvil

A local, extensible desktop core. Anvil is not an app with features — it is the foundation
other things are built on: an append-only event log, a flow engine that orchestrates typed
capabilities, and an extension system in which everything above the core is a plugin.

Stack: Electron + React + TypeScript. What changed lately and when: [CHANGELOG.md](CHANGELOG.md).

Status: **v1** — a packaged macOS desktop app: local install, tray residency, crash honesty,
and a release smoke gate run against the packaged artifact. Updates are manual reinstalls;
there is no auto-update machinery, and adding it later is additive.

## The idea

One log of small, type-separated facts is the source of truth. Everything that happens —
user prompts, sensor readings, model replies, flow runs, rejections — is appended to it.
Flows are data: a trigger, a list of nodes, edges between them. Capabilities are typed
functions registered by extensions. Above the core there are no privileged concepts:
chat, providers, memory, schedules are all built from the same three parts.

The mental model in one line:

> **Triggers are driving adapters, flows are the application layer, capabilities are the implementations.**

An inbound surface (HTTP listener, scheduler, event bus consumer) matches an active flow's
trigger and starts a run. The flow engine invokes capabilities, passing validated data along
edges. Capabilities emit facts back into the log. Views and MCP tools call capabilities
directly, without flows.

## Principles

- **Domain-agnostic core.** The core knows only: Event (fact), Source, Flow, Trigger,
  Capability, View, Revision, Stream, Settings. No "chat", no "model", no "agent". Those are
  extensions.
- **The log is truth; context is ephemeral.** Durable facts are logged and queryable;
  transient data (stream chunks, live coordination) travels as signals and never touches the log.
- **One schema per capability powers everything.** The same zod schema drives typed edge
  validation, settings/node forms, MCP tool input schemas, and runtime validation.
- **MCP parity.** Every driving port has an MCP surface by default. UI and MCP are two driving
  adapters over the same usecases; sensitive operations route through an approval gate.
- **Hexagonal.** Dependencies point inward: domain ← application ← infrastructure. The
  direction is enforced by a lint gate, not by discipline (mechanism and its current
  deferral: ADR-0010).
- **Extensions have no kinds.** An extension is a manifest plus capabilities, views, and
  optionally shipped flows. That is the whole taxonomy.

## Not in v1

Agent/judgment layer, long-term memory, personas, voice, overlay UI, image/3D generation,
teams/ACP, third-party distribution, multi-device sync, log retention/compaction,
request/reply webhooks (correlation ids come later), sandboxing (approval + hash pinning +
declared permissions instead).

## Install and run

From a checkout: `make dev` runs the shell against the repository's extensions; `make verify`
runs every gate.

A packaged build lives in `release/`: `make install-local` copies `Anvil.app` into
`/Applications`, or mount the `.dmg` and drag it. The app keeps its data under
`~/Library/Application Support/Anvil/` (see [docs/ui-shell.md](docs/ui-shell.md)) and updates
by reinstalling a newer build over the old one; the log and the user's extensions survive.

Releasing is a checklist, not a habit: [`.specs/workflow.md`](.specs/workflow.md) carries it —
version bump, changelog note, `make verify` green, `make release` (build, smoke gate against
the packaged artifact, tag). Pushing the tag needs explicit approval.

## Documents

| Doc                                          | Subject                                                                       |
| -------------------------------------------- | ----------------------------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md) | Hexagonal layers, engines, packages, the trigger→flow→capability mapping      |
| [docs/event-log.md](docs/event-log.md)       | Fact shape, facts vs signals, registries, query port, pagination, projections |
| [docs/capabilities.md](docs/capabilities.md) | Extension model, capability contract, zod single source of truth, blackboard  |
| [docs/flows.md](docs/flows.md)               | Flow data model, execution, dynamic binding, revisions, run facts             |
| [docs/triggers.md](docs/triggers.md)         | Unified trigger model: event, http, cron/once, manual; inbound adapters       |
| [docs/streaming.md](docs/streaming.md)       | Stream registry, start/terminal facts, chunk signals, attach semantics        |
| [docs/mcp.md](docs/mcp.md)                   | MCP parity rule, mounts, approval gate, derived tool schemas                  |
| [docs/ui-shell.md](docs/ui-shell.md)         | Shell layout contract, view contributions, dynamic settings, design system    |
| [docs/tooling.md](docs/tooling.md)           | The stack and what each tool is for                                           |
| [docs/glossary.md](docs/glossary.md)         | The nouns, pinned                                                             |
| [docs/naming.md](docs/naming.md)             | The identifier mold and its review checklist                                  |
| [CHANGELOG.md](CHANGELOG.md)                 | What changed and exactly when                                                 |
| `.specs/adr/`                                | Decision records: the significant choices and their alternatives              |
