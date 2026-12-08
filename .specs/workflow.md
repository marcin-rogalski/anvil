# Workflow rules

How work happens in this repository. The taxonomy that says where each kind of
information lives is `.specs/README.md`.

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

## Task lifecycle

One epic at a time, in its own Orca worktree. Within an epic:

1. Claim: mark the task line in `.specs/plan/<epic>.md` as the one being done.
2. Implement top-down; tests ship in the same commit (rule above).
3. Run the gates: `make verify`.
4. Sync docs: a behavior change updates `docs/` in the same commit — lying docs are bugs.
5. Add the changelog entry (rule below), unless the commit carries `[no-changelog]`.
6. Check the task off in the plan; update the Orca card comment.
7. Commit. An epic ends when its acceptance holds and the owner approves the merge.

## The AI team

Work is decomposed and assigned by the AI team: roles in `.specs/team/roles/`, the world
skill in `.claude/skills/ai-team/SKILL.md`, and the install check in
`.scripts/check-ai-team.mjs`.

## Commit conventions

The message says why and which failure the change prevents; what changed is visible in
the diff. Stage files by name — never `git commit -a`, which also takes work that was
already uncommitted. A merge of an epic lands on `main` fast-forward when its gates
are green and the owner approved; the Orca card carries the state until then.

## Doc-sync rule

A commit that changes behavior (`packages/*/src`, `src/`) must update `docs/` or the
changelog in the same commit, or carry `[no-changelog]` in the commit body. The
`prepare-commit-msg` hook enforces it (`.scripts/check-doc-sync.mjs`); a doc that
describes what the code no longer does is a bug, fixed in the same commit.

## Changelog rule

Root `CHANGELOG.md` is the history: monthly sections, day-dated entries, one to three
lines, epic and task reference. The sha appears when an entry summarizes commits that
already exist (a branch range); the commit being written never cites itself.

- Earns an entry: behavior changes, new or changed gates, doc moves and deletions,
  decisions with a user-visible effect, epics merging.
- Does not: trivial refactors, test-only commits, formatting, dependency bumps without
  behavior change — those live in git alone.
- Compaction: entries older than three months, or a month section that outgrows its
  block, are compacted by the `compact-changelog` skill into a summarized block. Git
  keeps the detail; the changelog keeps the digest.

## ADR triggers

Write an ADR when a choice is significant and contested: toolchain, storage, wire or
module boundaries, anything a later epic inherits and cannot cheaply reverse. Not an
ADR: local implementation details, style, anything a doc can state without an argument.
Index and template: `.specs/adr/README.md`.

## How the owner works

- Discuss before building: the full scope is agreed before code, and decisions are
  recorded as ADRs, never made silently. Pushback and precise corrections are welcome —
  a wrong proposal corrected early becomes a better decision (ADR-0005's origin).
- Architecture first: ports, contracts and data shapes before implementation details.
- Deliverables are reviewed before the next task proceeds; do not run ahead of approval.
- Planning is Jira-style: `.specs/plan/` is the board, one epic at a time.

## Skills convention

`skills/` holds step-by-step recipes for recurring work (`add-capability`,
`write-adr`, `compact-changelog`, …). A recipe references docs and gates; it never
restates them, because a restated fact rots in two places. Dynamic data — current
capability list, plan state, recent history — comes from tools and skills, never from
prose.

The repository has no remote yet, so `make verify` is the CI-equivalent: the
same eight gates, run by the same command, on the same machine. No gate lives
only in a hosted runner. When a remote is added, a GitHub Actions workflow runs
`make verify` on push and pull requests, and this section is replaced by that
workflow file.

## Release checklist

`make release` is the gate; the checklist is the human half before it:

1. Bump the version in `package.json`.
2. Add a changelog note for the version.
3. `make verify` green.
4. `make release`: build the dmg, run `.scripts/smoke-release.mjs` against it, tag `v<version>`.
5. Push the tag only with explicit approval; v1 ships by manual reinstall.
