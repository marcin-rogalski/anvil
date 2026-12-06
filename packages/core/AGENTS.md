# packages/core

The engines: log, flow, extension — plus the hexagon that holds them.

## Boundaries

- `domain/` imports nothing: no node, no infrastructure, no application.
- `application/` imports `domain/` and declares ports (`application/ports/`); it never
  imports `infrastructure/`.
- `infrastructure/` implements the ports; it is the only layer that touches a library.
- Nothing outside the package imports `infrastructure/` except the composition root in
  the repo root `src/`.
- Direction is review-enforced until a revisit trigger fires: ADR-0010.

## Naming

Domain nouns come from `docs/glossary.md`; identifier molds are in `docs/naming.md`.

## Tests

Colocated unit and contract tests; run them with
`pnpm exec vitest run --project core`. Contract tests exercise the real adapter — no
mocking SQLite, the bus or the loader (`.specs/workflow.md`).
