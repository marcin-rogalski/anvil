# Tooling

The stack and what each piece is for. Contested choices are argued in `.specs/adr/`; this
doc is the descriptive inventory. Nothing here is incidental — every tool earns its place
against a requirement we actually have.

| Role                    | Choice                                                       | Why                                                                                                                                                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Desktop shell           | **Electron** (v1)                                            | One language end-to-end (TS core + TS extensions + React UI) kills the Rust↔TS wire drift that broke Monday; extensions load natively; mature e2e story. Trade-offs and the Tauri alternative: ADR-0001                                                                              |
| UI                      | **React 19**                                                 | The owner's preference and the ecosystem default; views are React contributions by contract (`docs/ui-shell.md`)                                                                                                                                                                     |
| Build                   | **Vite + electron-vite**                                     | Fast dev loop for renderer and main; one build tool across the workspace                                                                                                                                                                                                             |
| Language                | **TypeScript (strict)**                                      | Every contract in Anvil is typed; `strict` plus zod boundaries means untyped data cannot cross a port                                                                                                                                                                                |
| Storage                 | **SQLite via `node:sqlite`**, WAL                            | Single file, zero-ops, transactional; one database holds log, flow revisions, settings, approvals. Chosen over alternatives in ADR-0003; the driver is Node's built-in `node:sqlite`, so Electron ships it with no native rebuild — ADR-0003's better-sqlite3 rebuild warning is why |
| Schemas                 | **zod 4**                                                    | One schema per capability powers edge validation, forms, MCP tool schemas, and runtime checks — the single source of truth (ADR-0008); `z.toJSONSchema()` is native in v4                                                                                                            |
| MCP                     | **@modelcontextprotocol/sdk** (Streamable HTTP + in-process) | The parity rule (`docs/mcp.md`) needs a maintained server implementation, not a hand-rolled JSON-RPC layer                                                                                                                                                                           |
| Flow canvas             | **React Flow (xyflow)**                                      | The React twin of the Vue Flow editor n8n uses; battle-tested node/edge canvas, works as a plain view over our flow documents                                                                                                                                                        |
| Scheduling              | **node-cron** (behind `SchedulerPort`)                       | Small, stable cron parsing; the port keeps the engine independent of the library                                                                                                                                                                                                     |
| Unit/integration tests  | **Vitest**                                                   | Three projects in one runner: core (node), ui (jsdom), app (node); v8 coverage is scoped to core until other packages earn it                                                                                                                                                        |
| E2E                     | **Playwright**                                               | First-class Electron support (drives the real app window); replaces Monday's webdriverio + tauri-service stack with fewer moving parts and better traces                                                                                                                             |
| Lint/architecture gates | **Biome linter**                                             | Recommended rules on every linted file; boundary enforcement deferred to ADR-0010 until a TS7-compatible parser or importer-conditional rule exists                                                                                                                                  |
| Dead code               | **knip**                                                     | Unused exports/files fail CI; Monday's audit found 6 stale types — the gate exists to keep that count at zero                                                                                                                                                                        |
| Contrast                | **script + tokens.css check**                                | WCAG 2.2 AA over the semantic fg/bg pair of every mode block in tokens.css; new modes are checked the moment they exist (transplanted from Monday)                                                                                                                                   |
| Hooks                   | **lefthook**                                                 | Pre-commit: Biome check on staged files, typecheck, and the vitest projects touched by the staged paths                                                                                                                                                                              |
| Formatting              | **Biome**                                                    | Formatter for code, css, json and markdown; `biome.json` holds the style; `make format-check` gates it; the same Biome lints, because no ESLint parser reads TS 7 yet (ADR-0010)                                                                                                     |
| Repo layout             | **pnpm workspaces**                                          | `packages/core`, `packages/sdk`, `packages/ui`, `src/` (root app), `extensions/*` (see `docs/architecture.md`)                                                                                                                                                                       |

## Quality gates

`make verify` runs these in order; until the repo has a remote it is also the CI
equivalent (`.specs/workflow.md`):

1. `tsc -b` (strict) — workspace-wide, including e2e specs and configs.
2. `biome lint .` — recommended rules; boundary enforcement deferred (ADR-0010).
3. `biome format .` — the style in `biome.json`.
4. `check-agents` — no AGENTS.md carries rot-prone patterns (dates, versions, status
   words, counts); the pattern list lives in `.scripts/check-agents.mjs`.
5. `vitest run` — unit + contract tests; every port gets contract tests against its
   real adapters as it lands.
6. `playwright test` — e2e journeys against the built app (chat turn, webhook→flow,
   cron→flow, approval round-trip arrive with their epics). The gate builds the app and
   fetches the Electron binary once before any worker starts.
7. `awaiting-backend` — specs in `tests/e2e/awaiting-backend/` must stay red; a spec
   that turns green or is empty fails the gate.
8. `knip` — zero unused exports or files. Root dependencies the bundle externalizes are
   invisible to the static graph and sit in `ignoreDependencies`: `@modelcontextprotocol/sdk`
   resolves from the root `node_modules` at runtime, never from a root import.
9. Contrast check — every mode's semantic fg/bg pair, WCAG 2.2 AA.

One gate lives outside `make verify`: the doc-sync rule, enforced by the
`prepare-commit-msg` hook (`.scripts/check-doc-sync.mjs`), because it needs the commit
message, which verify never has.

Two more gates come with their epics: **MCP parity** (driving ports vs exposed
tools, `docs/mcp.md`) and **schema-parity** (every capability schema round-trips to
a valid JSON Schema for the form renderer and MCP, ADR-0008).

Mutation testing (Stryker) is available in the toolkit but deliberately not a v1 gate —
Monday's audit showed mutation gates rot when teams silence them in UI code; we'd adopt it
with coverage thresholds on `core` first, not everywhere at once.

## Design canvas

`make canvas` builds the design canvas: one self-contained HTML file at
`reports/canvas/anvil-canvas.html`; `node .scripts/build-canvas.mjs <path>` writes it elsewhere.
The shell lives in `src/canvas/` and holds one page per extension being designed. Each extension draws its
page from its own components and exports it as `<package>/canvas`, so a design is
reviewed in the components the app ships. The build fails past 512 KB, the limit of a chat
page that loads nothing from the network.

## Explicitly rejected

- **Rust core / Tauri** — not for v1 (ADR-0001); revisit only if footprint ever matters.
- **n8n (or any external workflow engine)** — no custom UI in nodes, fair-code license,
  second runtime and database, loose JSON typing; we'd rebuild the UI anyway. Anvil
  implements the pattern natively with typed capabilities and dynamic binding, which n8n
  structurally cannot do.
- **Git as the flow store in v1** — ADR-0004; the port leaves the door open.
- **A custom MCP transport** — the SDK is the point; hand-rolling JSON-RPC recreates the
  unversioned-wire problem Monday suffered.
