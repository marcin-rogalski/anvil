# The .specs taxonomy

Where each kind of information lives. One fact, one home: if the same fact appears in two
files, one of them is wrong and the review fixes it in the same commit.

| Location              | Kind                                                      | Tense and rule                                                                 |
| --------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `README.md`           | Project face: concept, principles, index of docs          | Present tense; concept level — architecture detail lives in `docs/`            |
| `docs/`               | System description: how Anvil works                       | Present tense; a doc that describes what is not built yet is a bug             |
| `.specs/adr/`         | Decisions: why, with the alternatives that lost           | Past tense; immutable once accepted — a changed decision is a new ADR          |
| `.specs/plan/`        | Work: what and in what order                              | The checkboxes are the board; an epic is done when its acceptance holds        |
| `.specs/design/`      | Design: the direction and the mock a UI epic builds to    | The target until `@anvil/ui` implements it; from then on the code is the truth |
| `.specs/workflow.md`  | Process: how we work here                                 | Present tense; rules, not state                                                |
| `CHANGELOG.md` (root) | History: what changed and exactly when                    | Past tense; compacted by `skills/compact-changelog`, git keeps the detail      |
| `skills/`             | Recipes: how to do recurring work                         | Present tense; references docs, never restates them                            |
| `AGENTS.md`           | Constants and guides for an agent with zero prior context | Present tense; invariants, map, commands, pointers — never state; rot-checked  |

## Rules

- **No status documents.** Progress lives in plan checkboxes, the changelog and git. A
  "current state" file is an anti-pattern: it rots the moment it is written (Monday's
  `przeglad-stanu` is the cautionary tale).
- **Dynamic questions get tools, not prose.** "Which capabilities exist?", "what is the
  plan state?", "what changed lately?" are answered by a script or a skill, and every
  AGENTS.md points at the tool that answers.
- **ADRs are immutable.** Status moves forward only (Proposed → Accepted → Superseded);
  a superseded decision is a new record that names its predecessor.
- **AGENTS.md holds constants and guides only.** `.scripts/check-agents.mjs` fails any
  AGENTS.md carrying rot-prone patterns (dates, versions, status words, counts).
