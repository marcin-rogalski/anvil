# Tooling

The stack and what each piece is for. Contested choices are argued in `.specs/adr/`; this
doc is the descriptive inventory. Nothing here is incidental — every tool earns its place
against a requirement we actually have.

| Role                    | Choice                                                       | Why                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop shell           | **Electron** (v1)                                            | One language end-to-end (TS core + TS extensions + React UI) kills the Rust↔TS wire drift that broke Monday; extensions load natively; mature e2e story. Trade-offs and the Tauri alternative: ADR-0001 |
| UI                      | **React 19**                                                 | The owner's preference and the ecosystem default; views are React contributions by contract (`docs/ui-shell.md`)                                                                                        |
| Build                   | **Vite + electron-vite**                                     | Fast dev loop for renderer and main; one build tool across the workspace                                                                                                                                |
| Language                | **TypeScript (strict)**                                      | Every contract in Anvil is typed; `strict` plus zod boundaries means untyped data cannot cross a port                                                                                                   |
| Storage                 | **SQLite via better-sqlite3**, WAL                           | Single file, zero-ops, transactional; one database holds log, flow revisions, settings, approvals. Chosen over alternatives in ADR-0003                                                                 |
| Schemas                 | **zod 4**                                                    | One schema per capability powers edge validation, forms, MCP tool schemas, and runtime checks — the single source of truth (ADR-0008); `z.toJSONSchema()` is native in v4                               |
| MCP                     | **@modelcontextprotocol/sdk** (Streamable HTTP + in-process) | The parity rule (`docs/mcp.md`) needs a maintained server implementation, not a hand-rolled JSON-RPC layer                                                                                              |
| Flow canvas             | **React Flow (xyflow)**                                      | The React twin of the Vue Flow editor n8n uses; battle-tested node/edge canvas, works as a plain view over our flow documents                                                                           |
| Scheduling              | **node-cron** (behind `SchedulerPort`)                       | Small, stable cron parsing; the port keeps the engine independent of the library                                                                                                                        |
| Unit/integration tests  | **Vitest**                                                   | Workspace-native, fast, coverage built in; the whole monorepo tests in one runner                                                                                                                       |
| E2E                     | **Playwright**                                               | First-class Electron support (drives the real app window); replaces Monday's webdriverio + tauri-service stack with fewer moving parts and better traces                                                |
| Lint/architecture gates | **ESLint + eslint-plugin-boundaries**                        | Enforces the hexagon's dependency direction mechanically (ADR-0002) — Monday proved this gate works                                                                                                     |
| Dead code               | **knip**                                                     | Unused exports/files fail CI; Monday's audit found 6 stale types — the gate exists to keep that count at zero                                                                                           |
| Contrast                | **script + tokens.css check**                                | WCAG 2.2 gate over every color pair in light/dark/high-contrast (transplanted from Monday)                                                                                                              |
| Hooks                   | **lefthook**                                                 | Format + lint + typecheck + affected tests on commit                                                                                                                                                    |
| Formatting              | **Biome**                                                    | Formatter for code, css, json and markdown; `biome.json` holds the style; `make format-check` gates it; lint stays ESLint because boundaries (ADR-0002) need its plugin                                 |
| Repo layout             | **pnpm workspaces**                                          | `packages/core`, `packages/sdk`, `packages/ui`, `src/` (root app), `extensions/*` (see `docs/architecture.md`)                                                                                          |

## Quality gates (CI)

1. `tsc --noEmit` (strict) — workspace-wide.
2. `eslint .` — includes boundaries rules; architecture violations are lint errors.
3. `vitest run` — unit + integration; every port has contract tests against its adapters.
4. `playwright test` — e2e journeys against the built app (chat turn, webhook→flow, cron→flow,
   approval round-trip).
5. `knip` — zero unused exports.
6. Contrast check — every token pair, all three modes.
7. **MCP parity check** — driving ports vs exposed tools, no drift (`docs/mcp.md`).
8. **Schema-parity check** — every capability's input schema round-trips to a valid JSON
   Schema (the form renderer and MCP both consume it; a schema that can't convert is a bug).

Mutation testing (Stryker) is available in the toolkit but deliberately not a v1 gate —
Monday's audit showed mutation gates rot when teams silence them in UI code; we'd adopt it
with coverage thresholds on `core` first, not everywhere at once.

## Explicitly rejected

- **Rust core / Tauri** — not for v1 (ADR-0001); revisit only if footprint ever matters.
- **n8n (or any external workflow engine)** — no custom UI in nodes, fair-code license,
  second runtime and database, loose JSON typing; we'd rebuild the UI anyway. Anvil
  implements the pattern natively with typed capabilities and dynamic binding, which n8n
  structurally cannot do.
- **Git as the flow store in v1** — ADR-0004; the port leaves the door open.
- **A custom MCP transport** — the SDK is the point; hand-rolling JSON-RPC recreates the
  unversioned-wire problem Monday suffered.
