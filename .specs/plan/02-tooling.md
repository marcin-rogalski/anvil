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
- [x] Lint gate via Biome recommended rules (`make lint`); the element-boundary
      rules are deferred to ADR-0010 — no TS7-compatible parser or
      importer-conditional allowlist rule exists yet — so the hexagon direction
      (domain ← application ← infrastructure, `extensions/*` import only
      `@anvil/sdk`) is reviewed by hand until a revisit trigger fires
- [x] Vitest: three projects — core (node), ui (jsdom), app (node, so colocated root
      `src/` tests cannot be silently missed); v8 coverage is root-scoped to
      `packages/core` with thresholds scaffolded at zero (vitest 5 makes coverage a
      root-only option)
- [x] Playwright + Electron e2e harness: `make e2e` builds the app first, then runs
      journeys from `tests/e2e/`; first journey: _window opens, placeholder visible_
- [x] `tests/e2e/awaiting-backend/` convention from day one: specs for not-yet-built
      behavior must fail; `.scripts/check-awaiting-backend.mjs` fails on a spec that
      turns green by accident or collects no tests (verified in all three states)
- [x] knip config: unused exports/files fail; baseline zero. Config carries entries for
      `.scripts/*.mjs` and the awaiting-backend config (Makefile- and gate-invoked,
      invisible to knip), ignores the `make` binary and Biome (invoked from scripts and
      hooks), and ignores ui's react devDeps (implicit jsx-runtime use)
- [x] Contrast gate: `.scripts/check-contrast.mjs` over `tokens.css` — the semantic
      fg/bg pair of every mode block, WCAG 2.2 AA; light/dark/high-contrast modes join
      the gate the moment the tokens define them; proven to fail a deliberate
      low-contrast pair
- [x] lefthook: pre-commit = `.scripts/pre-commit.mjs` — Biome check on staged files,
      typecheck, and the vitest projects touched by staged paths
- [x] CI: no remote exists yet, so `make verify` is the documented CI-equivalent;
      decision and revisit trigger (add a remote → GitHub Actions) in
      `.specs/workflow.md`
- [x] `reports/` gitignored (epic 01); `coverage/` added; gate logs reproducible locally

## Acceptance

- `make verify` from clean runs: typecheck → lint → unit/integration → e2e → knip →
  contrast, with a summary table.
- A deliberate boundaries violation (extension importing `@anvil/core`) fails lint:
  deferred to ADR-0010 — no mechanical boundary gate on TS7 yet, review enforces
  the direction until a revisit trigger fires.
- A deliberate unused export fails knip; a deliberate low-contrast token fails the gate.
- The e2e journey passes against a built app, not a dev server.
