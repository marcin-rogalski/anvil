# Workflow rules

How work happens in this repository. Epic 03 completes this file (commit
conventions, AGENTS.md guidance, changelog rules); rules decided before that
land here first.

## The Makefile and .scripts/ are the action surface

Every action the repository needs — dev, build, test, typecheck, lint, e2e,
contrast, release checks — exists as a Makefile target or a script under
`.scripts/`. Orca tooling, automations and other external runners are
accelerators on top: when they exist, they invoke these targets, and nothing
lives only inside them. A fresh clone with make and pnpm must be able to do
everything an Orca user can.

Why: Orca state does not travel with the repository. An action that exists only
in an Orca automation breaks on a fresh clone, in CI, and for any agent or
person not sitting inside Orca.

## Tests ship with the code, and only pay for themselves

Every behavior change carries its tests in the same commit: unit tests for pure
logic and invariants, contract tests for every port against its real adapter,
e2e (Playwright over the real app) for user-visible journeys. Coverage is a
signal, not a target; there is no percentage gate.

A test earns its place by failing when behavior a caller or user depends on
regresses. Tests that only move a number are rejected in review and deleted:
asserting constants, mocking the unit under test, snapshot-only tests, and
asserting absence of behavior, which also needs an ADR per the plan's working
agreement.

Hygiene: one behavior per test and the name states it. Three tiers: unit
tests colocate beside the file they test; integration and contract tests
colocate beside the adapter they exercise; e2e lives in tests/e2e/. No other
test directory exists. Integration tiers never mock SQLite, the bus or the
loader; the same schema and contract fixtures are shared, never copied.

Specs for behavior that is not built yet live in `tests/e2e/awaiting-backend/`
and must stay red; the `awaiting-backend` gate fails if one turns green by
accident or is empty. When the behavior lands, the spec moves into the main
suite in the same commit.

## CI is local until a remote exists

The repository has no remote yet, so `make verify` is the CI-equivalent: the
same eight gates, run by the same command, on the same machine. No gate lives
only in a hosted runner. When a remote is added, a GitHub Actions workflow runs
`make verify` on push and pull requests, and this section is replaced by that
workflow file.
