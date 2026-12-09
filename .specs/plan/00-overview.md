# Anvil — plan

The plan is composed of **epics**: one file each in this folder, Jira-style. An epic delivers
one piece of functionality **in full** — a working, gated, documented increment. Tasks are
checkboxes inside the epic file; this folder is the board. Phases order the epics by
dependency; numbers suggest execution order but dependencies rule.

## Epic index

| #   | Epic                                                      | Phase          | Depends on                 | Delivers                                                                           |
| --- | --------------------------------------------------------- | -------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| 01  | [Scaffolding](01-scaffolding.md)                          | A foundations  | —                          | Monorepo runs; Electron window opens; git initialized                              |
| 02  | [Tooling](02-tooling.md)                                  | A foundations  | 01                         | All quality gates runnable via `make verify`; boundaries enforced                  |
| 03  | [AI workflow & rules](03-ai-workflow.md)                  | A foundations  | 01, 02                     | AGENTS.md per package, workflow doc, project skills                                |
| 04  | [Event log](04-event-log.md)                              | B core engines | 02                         | Facts append/query with registries, rejection, keyset paging                       |
| 05  | [Event bus](05-event-bus.md)                              | B core engines | 04                         | Fact/signal dispatch; emit + broadcast; subscriptions                              |
| 06  | [Streaming](06-streaming.md)                              | B core engines | 05                         | Stream registry; ≤4 log rows per stream; attach iterables                          |
| 07  | [SDK & capability contract](07-sdk-capabilities.md)       | C flows        | 04, 05                     | Capabilities definable, registered, invoked directly                               |
| 08  | [Flow store & revisions](08-flow-store.md)                | C flows        | 04, 07                     | Flows saved as content-addressed revisions; active/proposed                        |
| 09  | [Flow engine](09-flow-engine.md)                          | C flows        | 05, 07, 08                 | Runs execute: nodes, edges, blackboard, manual + event triggers                    |
| 10  | [Extension engine](10-extension-engine.md)                | C flows        | 07, 08                     | File-based extensions: approval, hash-pinned load, lifecycle                       |
| 11  | [HTTP webhooks](11-http-webhooks.md)                      | C flows        | 09                         | Flows triggered by validated HTTP calls at the edge                                |
| 12  | [Schedules](12-schedules.md)                              | C flows        | 09                         | Flows triggered by cron/once; scheduler as a source                                |
| 13  | [Design system & forms](13-design-system.md)              | D surfaces     | 02                         | Tokens, components, contrast gate, schema→form renderer                            |
| 14  | [Shell & log explorer](14-shell-log-explorer.md)          | D surfaces     | 04, 10, 13                 | App shell contract; views; settings; extensions view; fact browser                 |
| 15  | [Approval gate](15-approval-gate.md)                      | D surfaces     | 04, 09, 14                 | Sensitive/agent-originated ops route through human approval                        |
| 16  | [MCP server & parity](16-mcp.md)                          | D surfaces     | 07–12, 15                  | Every driving port exposed over MCP; parity gate; two mounts                       |
| 17  | [Flow designer](17-flow-designer.md)                      | E proof        | 09, 12, 13, 14, 15         | Canvas editor over flow documents; typed edges; revisions UI                       |
| 18  | [Chat & providers](18-chat-providers.md)                  | E proof        | 06, 07, 09–11, 14, 16      | The capstone: chat over real providers with streaming, end-to-end                  |
| 19  | [Distribution](19-distribution.md)                        | E proof        | 18                         | Packaged app, tray residency, local install, release smoke                         |
| 20  | [Surface shell](20-surface-shell.md)                      | F product      | 14, 19                     | System shell frame; surface slots; inspector drawer; approvals as notifications    |
| 21  | [Shell hardening](21-shell-hardening.md)                  | F product      | 20                         | Keyboard-complete inspector tabs; chat threads sidebar; e2e Electron install       |
| 22  | [App settings](22-app-settings.md)                        | F product      | 15, 16, 20                 | Settings sections that persist; listener and MCP status chips                      |
| 23  | [Flow designer redesign](23-flow-designer-redesign.md)    | F product      | 17, 20, 22                 | Home list with details; editor with pointer links, toolbox drag, resizable columns |
| 24  | [Chat, context and sessions](24-chat-context-sessions.md) | F product      | 06, 07, 09, 15, 16, 20, 23 | Chat surface, sessions as facts, visible context; three extensions over slots      |
| 25  | [Flow designer follow-ups](25-flow-designer-followups.md) | F product      | 23                         | The two minor defects the epic-23 merge audit left open                            |
| 26  | [MCP client](26-mcp-client.md)                            | F product      | 10, 15, 22, 24             | A common place to manage external MCP servers; their tools in the agent's context  |

## Dependency graph

```
01 ──▶ 02 ──▶ 03
 │      │
 │      ▼
 │      13 ─────────────────┐
 │      │                   │
 ▼      ▼                   ▼
04 ──▶ 05 ──▶ 06            │
 │      │      │            │
 ▼      ▼      │            │
07 ──▶ 08 ──▶ 09 ──▶ 11     │
 │      │      │      12    │
 ▼      ▼      ▼      │     │
10 ──────────────▶ 14 ◀─────┘
              15 ◀── 09,14
              16 ◀── 07–12,15
              17 ◀── 09,12,13,14,15
              18 ◀── 06,07,09–11,14,16
              19 ◀── 18
              20 ◀── 14,19
              21 ◀── 20
              22 ◀── 15,16,20
              23 ◀── 17,20,22
              24 ◀── 06,07,09,15,16,20,23
              25 ◀── 23
              26 ◀── 10,15,22,24
```

## Working agreement

1. **One epic at a time.** Claim it, work its tasks top-down, check them off _in the epic
   file_ as they complete.
2. **An epic is done when**: every task checked · acceptance criteria met · `make verify`
   green · docs/ and ADRs updated **in the same change** if behavior moved (lying docs are
   treated as bugs — Monday's lesson) · an entry added to root `CHANGELOG.md` · commits
   follow the conventions in [`.specs/workflow.md`](../workflow.md).
3. **New significant decision** discovered mid-epic → write an ADR in `.specs/adr/` before
   implementing it; never silently diverge from `docs/`.
4. **Bugs found outside the current epic** → small ones fix inline (named in the commit);
   larger ones become tasks in the owning epic or a new bug epic.
5. **Gates are non-negotiable**: a green suite is a requirement, not an aspiration. Tests
   that assert absence of behavior (Monday's `learn_bodies.len() == 0` pattern) require an
   ADR.
6. **One fact, one home.** The taxonomy in `.specs/README.md` (epic 03) assigns every kind
   of info one location: `docs/` describes the system (present tense), `.specs/` governs the
   work (decisions, plan, process), root `CHANGELOG.md` records history, `skills/` holds
   recipes. **No status docs** — progress lives in plan checkboxes, the changelog, and git.
   AGENTS.md files hold constants and guides only; dynamic data is answered by tools or
   skills, never written into agent-facing files.

## Definition of done (every epic)

- Functionality demonstrable: a script, a test journey, or a UI path shows it working.
- Contract tests for every port against its real adapter (no mocks standing in for SQLite,
  the bus, or the loader in integration tiers).
- `make verify` green: typecheck, lint (incl. boundaries), unit + integration tests, e2e
  where the epic adds a surface, knip, contrast where tokens changed.
- `docs/` reflects reality; glossary updated for any new noun; ADR added for any new
  significant decision; root `CHANGELOG.md` entry added; AGENTS rot-check green (agent-facing
  files remain constants-only).
