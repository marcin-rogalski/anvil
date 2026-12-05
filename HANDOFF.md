# HANDOFF — Anvil session bridge

> **Ephemeral document.** Written 2026-12-05 at the end of the concept session. The next
> session starts in this folder (`/Users/marcinrogalski/Projekty/anvil`) — read this file
> first, then follow §8. Delete once picked up, or fold anything durable into
> `.specs/workflow.md` (epic 03).

## 1. What Anvil is

A local, extensible desktop core (Electron + React + TypeScript) — not an app with
features, but the foundation everything else is built on: an append-only event log of
**facts**, a flow engine orchestrating typed **capabilities**, and an extension system where
everything above the core is a plugin. The core knows only: Fact, Source, Flow, Trigger,
Capability, View, Revision, Stream, Settings. There is no "chat", no "model", no "agent" in
the core — those are extensions.

The mental model, in the owner's crystallized words:

> **Triggers are driving adapters, flows are the application layer and domain, capabilities
> are the implementations.**

**Current state: concept phase. No code, no git.** 39 documents exist (README + 10 docs +
8 ADRs + 20 plan files) plus this handoff. `Makefile`, `.scripts/` are empty placeholders.
`src/` is an empty folder from the initial layout — the plan supersedes it with
`packages/` + `apps/` + `extensions/`; decide keep-vs-remove during epic 01.

## 2. Where this comes from: monday

Anvil is born from an audit of its predecessor, **monday** — a local AI-agent app
(Tauri/Rust + React/TS) whose vision docs Anvil generalizes. Monday's audit is the evidence
base for Anvil's design; the mapping is in §2.2.

**Monday lives at `/Users/marcinrogalski/Projekty/monday`.** Every monday reference below
is an absolute path because this session works inside anvil.

### 2.1 Monday sources

The audit is written **in Polish**; Anvil's docs are **in English** (owner's convention for
artifacts). The audit ran against monday commit `f7bf9b8` (+ uncommitted changes),
2026-12-05, "Runda 1". Note: the audit's index (`audit/README.md`) lists files 02–06 as
"not started" although they contain full Round-1 content — the index was never updated.

| File                                                                      | What's in it                                                                                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `/Users/marcinrogalski/Projekty/monday/audit/README.md`                   | Audit index, methodology, gate results                                                                                          |
| `/Users/marcinrogalski/Projekty/monday/audit/01-architektura.md`          | Layer map; all inference moved to a Node sidecar; event model missing; O(n) log reads                                           |
| `/Users/marcinrogalski/Projekty/monday/audit/02-modularnosc.md`           | Extension "bus"; pinning holes (TOCTOU, fail-open); no sandbox                                                                  |
| `/Users/marcinrogalski/Projekty/monday/audit/03-bugi.md`                  | Bugs: B1–B9 blocking, D1–D9 improvements, O1–O3 observations                                                                    |
| `/Users/marcinrogalski/Projekty/monday/audit/04-jakosc-kodu.md`           | Duplication; tests beside (not of) the real system; naming                                                                      |
| `/Users/marcinrogalski/Projekty/monday/audit/05-kontekst-pamiec-watki.md` | Context assembled in 3 layers; per-model behavior by string matching; compaction; memory; learn silently withdrawn              |
| `/Users/marcinrogalski/Projekty/monday/audit/06-inspiracje-zewnetrzne.md` | External research: OpenClaw, Letta/MemGPT, OpenHands, Google ADK, ACP, Mem0/Zep, Open WebUI, n8n-adjacent patterns              |
| `/Users/marcinrogalski/Projekty/monday/docs/zdarzenia.md`                 | Monday's event model: envelope (traceId/spanId, priority, source registry, rejection facts) — Anvil's fact model generalizes it |
| `/Users/marcinrogalski/Projekty/monday/docs/kontekst.md`                  | Continuous-context principle ("log is truth, context is ephemeral") — kept verbatim in spirit                                   |
| `/Users/marcinrogalski/Projekty/monday/docs/ustalenia.md`                 | Monday's decisions of record (partly stale — the audit proves several claims false)                                             |
| `/Users/marcinrogalski/Projekty/monday/docs/koncept.md`                   | The original vision Anvil generalizes                                                                                           |

### 2.2 Lessons → Anvil decisions (the "why" behind the design)

| Monday finding                                                      | Anvil's answer                                                                                                                      |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| B1: packaged release can't locate its sidecar (build-machine paths) | Electron single runtime (ADR-0001); epic 19 smoke runs against the **packaged** app and greps for build paths                       |
| B8: active model had three sources of truth + hardcoded default     | Facts only: `model.selected` in the log; "active model" is a projection (epic 04)                                                   |
| B9: full log read on every operation                                | Keyset pagination on `seq`; no unbounded read path exists in the port (epic 04)                                                     |
| D3/D4: TOCTOU hash-vs-import; fail-open approval                    | Loader hashes **the exact bytes it imports**; fail-closed approval registry (epic 10)                                               |
| 05: context in 3 layers, per-model toggles by name-string matching  | Capabilities + profiles **as data**; one zod schema per capability (ADR-0008); epic 18 acceptance asserts zero name-based inference |
| 05 §5.4: control directives smuggled in reply text                  | Typed facts/signals only; approvals travel as facts through a gate (epic 15), never as text                                         |
| Learn silently withdrawn while docs claimed it shipped              | Doc-sync rule: lying docs are bugs; doc-sync + rot-check gates (epic 03)                                                            |
| Scheduler bypassed the event model                                  | Scheduler **is** a source: fires `schedule.fired` facts (ADR-0006)                                                                  |
| 3–4 diverging thread projections                                    | One registered definition per projection (epic 04)                                                                                  |

## 3. Repo state

```
anvil/
├── README.md          concept: idea, principles, not-in-v1 list, doc index
├── Makefile           empty — epic 02 fills it
├── HANDOFF.md         this file (ephemeral)
├── docs/              10 concept docs: architecture, event-log, capabilities, flows,
│                      triggers, streaming, mcp, ui-shell, tooling, glossary
├── .specs/
│   ├── adr/           0001–0008, all Accepted
│   └── plan/          00-overview + 19 epics (01–19); Jira-style; all tasks unchecked
├── .scripts/          empty — epics 02/03
└── src/               empty placeholder, superseded by the plan (see §1)
```

Not done yet: `git init` (first task of epic 01), all code, all gates.

## 4. Key decisions (all recorded in `.specs/adr/`)

1. **Electron over Tauri** for v1 — one TS runtime end-to-end (0001)
2. **Hexagonal + domain-agnostic core** — boundaries enforced by eslint-plugin-boundaries (0002)
3. **SQLite single store** — log, revisions, settings, approvals; better-sqlite3 + WAL (0003)
4. **Content-addressed flow revisions** — SHA-256 ids, append-only, pointers in the log,
   `active`/`proposed` status (0004)
5. **Stream registry** — `stream.started` + one terminal fact (≤4 rows/stream), chunks as
   signals on `stream:<id>`, `bus.attach()` returns async iterables, engine-enforced
   termination (0005)
6. **Unified trigger model** — event/http/cron/once/manual are one mechanism fed by thin
   driving adapters; HTTP validated at the edge; scheduler is a source (0006)
7. **MCP parity** — every driving port has an MCP surface; schemas derived from zod;
   approval gate for sensitive/agent-originated ops; in-process + localhost HTTP mounts (0007)
8. **Zod single source of truth** — one schema powers edges, forms, MCP tools, runtime (0008)

Workflow decisions (owner's directives, encoded in epic 03): generic patterns only
(`AGENTS.md`, `skills/`, root `CHANGELOG.md` — no vendor paths); agent-facing files hold
**constants and guides only**, dynamic data comes from tools/skills, freshness enforced by a
rot-check gate; **changelog with compaction instead of status docs**; `.specs/README.md`
taxonomy = **one fact, one home** (docs/ describes the system, .specs/ governs the work,
CHANGELOG records history, skills/ holds recipes).

## 5. Concepts to internalize before working

Read `docs/glossary.md` first — it is the naming arbiter ("if two docs disagree, this is").
Core nouns: **Fact** (durable, logged) vs **Signal** (ephemeral, bus-only); **Capability**
(the only callable unit; typed zod both ends); **Flow** (data: trigger + nodes + edges,
dynamic capability binding); **Trigger** (fed by driving adapters); **Revision**
(content-addressed, active/proposed); **Stream** (registry + attach); **Blackboard**
(`provide`/`use` lazy cacheable getters within a run); **Approval gate** (pending facts,
human decides). The owner's naming mold (`<Noun>Port`, `<Verb><Object>Usecase`, driving
`Endpoint`/`Consumer`, PascalCase-per-class files) comes from his global `~/.claude/CLAUDE.md`
— auto-loaded in new sessions; Anvil follows it and epic 03 wires the wireable parts into
lint. Hexagonal shape follows the `hexagonal-architecture` skill (also auto-loaded).

## 6. How the owner works (observed this session)

- **Discuss before building.** Full scope agreed before code; decisions get recorded as
  ADRs, never made silently. He expects pushback and precise corrections — his streaming
  "iterator in payload" proposal became ADR-0005's registry after the serialization /
  single-reader / lifetime problems were explained; he accepted the correction happily.
- **Architecture-first**: ports, contracts, data shapes over implementation details.
- **Jira-style planning**: epics deliver functionality "in full"; tasks are checkboxes in
  the epic files; `.specs/plan/` is the board; one epic at a time.
- Conversation in English (he writes English; monday's docs were Polish — Anvil's are not).
- He reviews deliverables before proceeding; don't run ahead of his approval.

## 7. Next steps

1. Owner reviews the plan — `.specs/plan/00-overview.md` — epic boundaries are cheap to
   renumber now, expensive later.
2. **Epic 01 (scaffolding)**: pnpm workspaces, `packages/{core,sdk,ui}`, `apps/desktop`
   (electron-vite + React), `extensions/`, TS strict, Electron window opens, **git init +
   first commit**. Then epic 02 (tooling/gates), then 03 (AI workflow — its dry run tests
   the rules by using them).
3. Small open items he may want to decide: keep-or-remove the empty `src/`; default webhook
   port; changelog compaction threshold (3 months assumed); CI = GitHub Actions vs local-only
   `make verify` (recorded as a decision in `.specs/workflow.md` when epic 02 runs).

## 8. Suggested reading order for the new session

1. This file (`HANDOFF.md`).
2. `README.md` → `docs/glossary.md` → `docs/architecture.md`.
3. `.specs/plan/00-overview.md` (epic index, dependency graph, working agreement).
4. The epic you're about to execute.
5. Only if a lesson needs its evidence: the monday audit at the absolute paths in §2.

Suggested opening prompt for the new session:
**"Read HANDOFF.md and continue from there."**
