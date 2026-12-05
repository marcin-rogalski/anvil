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