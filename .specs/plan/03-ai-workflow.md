# Epic 03 — AI workflow & rules

**Phase**: A — foundations
**Depends on**: 01, 02
**Delivers**: a repo legible and workable by an agent with zero prior context, built on
generic patterns: `AGENTS.md` files holding **constants and guides only** (dynamic data
comes from tools/skills), a generic `skills/` directory, a compressible root `CHANGELOG.md`
instead of always-up-to-date status files, and a `.specs/` taxonomy defining what info lives
where. This epic is what makes every later epic cheap to execute.

## Principles (decided here; later epics inherit them)

- **Generic patterns**: `AGENTS.md`, `skills/`, root `CHANGELOG.md` — tool-agnostic, no
  vendor-specific paths anywhere.
- **Agent-facing files hold constants and guides only**: invariants, map, commands,
  pointers. No state, versions, counts, dates, or "current" lists — those rot. Dynamic
  questions ("which capabilities exist?", "what's the plan state?") are answered by tools or
  skills; every AGENTS.md points at the tool that answers them.
- **Changelog instead of status docs**: history is recorded as dated entries and compacted
  when old; progress lives in plan checkboxes, the changelog, and git — never in a
  "current state" document (Monday's lying `przeglad-stanu` is the anti-pattern).
- **Rules enforce freshness only**: gates catch rot (dates inside AGENTS.md, missing
  changelog entries); they never police prose.
- **One fact, one home**: the taxonomy in `.specs/README.md` assigns every kind of info
  exactly one location.

## Tasks

- [x] Root `AGENTS.md`: what Anvil is, the map, the commands, the invariant, the
      definition of done, glossary pointer. Constants-only; every dynamic question points
      at the tool or skill that answers it
- [x] AGENTS rot-check gate: `.scripts/check-agents.mjs` fails any `AGENTS.md` carrying
      rot-prone patterns (ISO dates, semver, status words, numeric counts); the pattern
      list lives in the script and is tunable there; wired into `make verify`
- [x] Per-package `AGENTS.md` (`packages/core`, `packages/sdk`, `packages/ui`, `src/`,
      `extensions/`): local rules only — boundaries and each package's test command;
      same constants-only policy
- [x] `.specs/workflow.md`: task lifecycle, commit conventions, doc-sync rule, changelog
      rule with the three-month compaction threshold, ADR triggers, branch/merge policy,
      skills convention; the handoff's durable owner-work rules folded in here
- [x] Root `CHANGELOG.md` + format: monthly sections, day-dated entries with epic/task
      references; a commit never cites its own sha; compaction demonstrated on seeded old
      entries (valid digest, every sha reachable in git)
- [x] `.specs/README.md` — the taxonomy with the one-fact-one-home rule and the ban on
      status documents
- [x] Naming enforcement: the mold mapped against the glossary in `docs/naming.md`; the
      wireable lint rules need a TS7-compatible parser that does not exist (ADR-0010), so
      they ship as a review checklist instead, with the deferral recorded
- [x] `skills/` (generic directory): `add-capability`, `add-trigger-kind`, `add-view`,
      `add-extension`, `write-adr`, `compact-changelog` — recipes reference docs, never
      restate them
- [x] Glossary cross-check: `manifest` and `port` were load-bearing but unpinned; added in
      the same change. Workflow vocabulary (gate, changelog, skill) lives in
      `.specs/README.md`, not the domain glossary
- [x] Doc-sync gate: the `prepare-commit-msg` hook runs `.scripts/check-doc-sync.mjs`;
      proven in all three directions (fail, marker, changelog staged)
- [x] `.specs/adr/README.md`: numbering, status lifecycle, template, index of 0001–0010
- [x] Dry run: `system.ping` fact type + colocated tests (31a6a17) written only by the
      rules; the rot-check and doc-sync gates ran against it and the changelog rule was
      clarified when the self-sha question surfaced

## Acceptance

- Cold session passes: given only "read AGENTS.md and do X", an agent finds the commands,
  the invariant, the gate to run, the doc to update, the changelog rule, and the ADR
  trigger — without asking.
- The rot-check gate fails a deliberately date-stamped AGENTS.md and passes the real ones;
  the doc-sync gate fails a behavior commit without a changelog entry.
- The changelog carries its first entry (this epic); `compact-changelog` produces a valid
  compacted block from seeded old entries.
- Taxonomy audit: every existing doc and spec file fits exactly one home in
  `.specs/README.md`; no fact lives in two files.
- The dry-run slice merged with docs synced, a changelog entry, and gates green.
