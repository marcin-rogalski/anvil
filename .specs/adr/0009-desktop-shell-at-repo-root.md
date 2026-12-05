# 9. The desktop shell lives at the repository root `src/`

- Date: 2026-12-05
- Status: Accepted

## Context

Epic 01 scaffolded the Electron shell as the workspace package `apps/desktop`, following the
initial layout in `docs/architecture.md`. The owner directed that the app's content sit
directly in the repository root's `src/`, removing the `apps/` level. The libraries
(`packages/core`, `packages/sdk`, `packages/ui`) stay workspace packages.

## Decision

The workspace root package **is** the Electron app. Its sources are `src/main`,
`src/preload`, `src/renderer`; its tests are `test/`. The app manifest, tsconfig,
`electron.vite.config.ts` and `vitest.config.ts` sit at the repository root, so
electron-vite's default entry points (`src/main/index.ts`, `src/preload/index.ts`,
`src/renderer/index.html`) resolve against the repo root with no config overrides.
`pnpm-workspace.yaml` lists `packages/*` and `extensions/*`; the root package is the app.

## Consequences

- **Positive**: the familiar single-`src/` Electron layout; one level less nesting between
  the repo root and the app.
- **Positive**: `make dev` / `make test` / `make typecheck` run the root project directly,
  with no per-package filtering.
- **Negative**: the root `package.json` plays two roles, workspace root and app manifest.
  Accepted: v1 has exactly one app.
- **Negative**: ADR-0001 and epic 01's acceptance text mention `apps/desktop`; this ADR
  supersedes those path references. Epic 01's checked task text stays as written, being a
  historical record.
- If a second host ever appears, apps split into `apps/`; not before.

## Alternatives considered

- **`apps/desktop` workspace package** (epic 01's shape) — rejected by owner directive: the
  level adds indirection without adding a boundary; hexagonal boundaries are enforced per
  package inside `packages/`.
- **`src/` as its own workspace package** (manifest inside `src/`) — rejected: it forces
  electron-vite entry-point overrides, whose defaults assume `src/main` below the package
  root, and puts a package manifest inside the source tree.
