# Epic 02 — Tooling

**Phase**: A — foundations
**Depends on**: 01
**Delivers**: the quality gate machine: one command runs everything, boundaries are lint
errors, e2e drives a real Electron window, dead code and contrast fail the build. Every
later epic inherits these gates automatically.

## Tasks

- [x] `Makefile`: `dev`, `build`, `verify`, `test`, `lint`, `typecheck`, `format`,
      `format-check`, `e2e`, `clean` — all delegating to `.scripts/`
- [x] `.scripts/verify.mjs`: runs every gate in order, prints one summary line per gate,
      writes logs to `reports/verify/` (Monday's pattern, minus the Rust half)
- [ ] ESLint 9 flat config + `eslint-plugin-boundaries`:
      core hexagon direction (domain ← application ← infrastructure);
      `sdk` imports nothing from core internals; `ui` imports nothing from core;
      `extensions/*` import **only** `@anvil/sdk`; tests exempt per tier
- [ ] Vitest: workspace config (node environment for core, jsdom for ui), coverage via v8;
      thresholds scaffolded for `packages/core` first
- [ ] Playwright + Electron e2e harness: builds the app (debug, webdriver-capable), runs
      journeys from `e2e/`; first journey: _window opens, placeholder visible_
- [ ] `e2e/awaiting-backend/` convention from day one: specs for not-yet-built behavior
      must fail; gate script refuses to pass while any spec is empty-and-green-by-accident
- [ ] knip config: unused exports/files fail; baseline zero from the start
- [ ] Contrast gate: `.scripts/check-contrast.mjs` over `tokens.css` — every semantic pair,
      light + dark + high-contrast, WCAG 2.2
- [ ] lefthook: pre-commit = format:check + lint staged + typecheck + tests affected by
      staged files
- [ ] CI workflow (GitHub Actions) running `make verify` — or, if the repo stays local,
      `make verify` as the documented CI-equivalent and the decision noted in
      `.specs/workflow.md`
- [ ] `reports/` gitignored; gate logs reproducible locally

## Acceptance

- `make verify` from clean runs: typecheck → lint → unit/integration → e2e → knip →
  contrast, with a summary table.
- A deliberate boundaries violation (extension importing `@anvil/core`) fails lint.
- A deliberate unused export fails knip; a deliberate low-contrast token fails the gate.
- The e2e journey passes against a built app, not a dev server.
