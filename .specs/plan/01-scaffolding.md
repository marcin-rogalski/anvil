# Epic 01 — Scaffolding

**Phase**: A — foundations
**Depends on**: —
**Delivers**: a running monorepo: pnpm workspaces with the five packages, an Electron app
that opens a window, TypeScript strict everywhere, git initialized. No functionality yet —
just the ground everything else is built on.

## Tasks

- [ ] `git init`; `.gitignore` (node_modules, dist, out, reports, *.log, .DS_Store, target)
- [ ] `pnpm-workspace.yaml`; workspace roots: `packages/core`, `packages/sdk`, `packages/ui`,
      `apps/desktop`, `extensions/`
- [ ] Root `package.json`: private, scripts delegating to `make` / `.scripts/`; pin package
      manager version via `packageManager` field
- [ ] TypeScript: base strict config (`strict`, `noUncheckedIndexedAccess`,
      `exactOptionalPropertyTypes`); project references per package; `tsc -b` green
- [ ] `apps/desktop`: electron-vite scaffold — main process entry, preload, React 19
      renderer; window opens with a placeholder; `pnpm dev` in desktop package launches it
- [ ] `packages/core`: empty hexagon skeleton — `domain/`,
      `application/ports/{usecases,adapters}/`, `application/usecases/`,
      `application/services/`, `infrastructure/{driving,driven,dtos}/`, composition roots
      (`composedDriven.ts`, `composedUsecases.ts`, `composedDriving.ts`, `index.ts`) with
      placeholder exports only
- [ ] `packages/sdk`: module skeleton with a `defineExtension` type placeholder; no runtime
- [ ] `packages/ui`: `tokens.css` skeleton with the three layers marked (primitives →
      semantic → component); one placeholder component
- [ ] `extensions/`: empty with README stating the contract points to `docs/capabilities.md`
- [ ] Cross-package imports resolve (desktop → core/sdk/ui; a scratch test proving it)
- [ ] First commit on `main`

## Acceptance

- Fresh clone → `pnpm install` → `make dev` (or `pnpm dev` in `apps/desktop`) opens the
  window with the placeholder.
- `tsc -b` and `pnpm test` (empty suites) green from clean.
- Package boundaries are importable but nothing crosses yet (no core↔sdk cycles).
- Git history starts clean; `git status` shows no generated artifacts.
