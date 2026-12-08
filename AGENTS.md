# AGENTS.md

What an agent with zero prior context needs. Constants and guides only — no state, no
versions, no counts, no "current" lists; `.scripts/check-agents.mjs` fails files that
carry rot-prone patterns. Every dynamic question points at the tool that answers it.

## What Anvil is

A local, extensible desktop core: an append-only fact log, a flow engine that
orchestrates typed capabilities, and an extension system in which everything above the
core is a plugin. The concept in full: `README.md`. The nouns in full:
`docs/glossary.md` — it is the arbiter when two docs use different words for one thing.

## The invariant

Triggers are driving adapters, flows are the application layer, capabilities are the
implementations. Dependencies point inward: domain ← application ← infrastructure.
An extension's module imports `@anvil/sdk` and nothing else; its view code, which the
renderer bundles, may also import the `@anvil/ui` design system. The mechanism that
enforces the direction, and the deferral that suspended it: ADR-0010.

## Map

| To look at                           | Where                                             |
| ------------------------------------ | ------------------------------------------------- |
| How the system works                 | `docs/`, starting at `docs/architecture.md`       |
| Why a decision was made              | `.specs/adr/`, index in its README                |
| What to build next and in what order | `.specs/plan/` — the checkboxes are the board     |
| How we work here                     | `.specs/workflow.md`, taxonomy `.specs/README.md` |
| Who does the work here               | `.specs/team/roles/`, the `ai-team` skill         |
| What changed and exactly when        | `CHANGELOG.md`                                    |
| Recurring recipes                    | `skills/`                                         |
| How the codebase names things        | `docs/naming.md`                                  |
| Commands and gates                   | `Makefile` and `docs/tooling.md`                  |

## Commands

`make verify` runs every gate. Individual gates: `make typecheck`, `make lint`,
`make format-check`, `make test`, `make e2e`, `make awaiting-backend`, `make knip`,
`make contrast`. The full action surface is the `Makefile`; every automatable action
exists as a target or a `.scripts/` script (`.specs/workflow.md`).

## Dynamic questions

| Question                                                    | Answered by                             |
| ----------------------------------------------------------- | --------------------------------------- |
| What should I work on?                                      | `.specs/plan/` checkboxes               |
| What changed lately, and when?                              | `CHANGELOG.md`                          |
| How do I add a capability, trigger kind, view or extension? | `skills/` recipes                       |
| How do I record a decision?                                 | `skills/write-adr`                      |
| How do I compact the changelog?                             | `skills/compact-changelog`              |
| Which gates exist and what does each catch?                 | `make verify` output; `docs/tooling.md` |

## Definition of done

- `make verify` green.
- Tests ship in the same commit, in the tier `.specs/workflow.md` assigns.
- Docs synced in the same commit; changelog entry unless the commit body carries
  `[no-changelog]`.
- Plan checkbox checked; Orca card comment updated.
