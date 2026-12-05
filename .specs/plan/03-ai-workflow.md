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

- [ ] Root `AGENTS.md`: what Anvil is (one paragraph from README), the map (docs/, .specs/,
      skills/, Makefile — where to look), commands (`make` targets), the architectural
      invariant (triggers = driving adapters, flows = application, capabilities =
      implementations), definition of done, glossary pointer. Constants-only policy
      applied; each dynamic question points at a skill/script instead of an answer.
- [ ] AGENTS rot-check gate: `.scripts/check-agents.mjs` fails any `AGENTS.md` containing
      rot-prone patterns (ISO dates, semver strings, status words: *currently / now /
      latest / TODO*, numeric counts); pattern list documented and tunable; wired into
      `make verify`.
- [ ] Per-package `AGENTS.md` (`packages/core`, `packages/sdk`, `packages/ui`,
      `apps/desktop`, `extensions/`): local rules only — boundaries ("extensions import sdk
      only", "domain imports nothing", "ui uses semantic tokens only"), each package's test
      command; same constants-only policy.
- [ ] `.specs/workflow.md`: task lifecycle (claim epic → tasks top-down → implement → gates
      → doc sync → changelog entry → check off → commit); commit conventions (why + failure
      prevented); **doc-sync rule** (behavior change updates `docs/` in the same commit —
      lying docs are bugs); **changelog rule** (what earns an entry: behavior changes, new
      gates, doc moves; what doesn't: trivial commits); ADR triggers; branch/merge policy;
      skills convention (generic `skills/` dir).
- [ ] Root `CHANGELOG.md` + format: monthly sections, day-dated entries — what changed
      (1–3 lines), epic/task reference, commit sha. **Compaction rule**: entries older than
      3 months (or past a section size) are compacted by the `compact-changelog` skill into
      a summarized block — git keeps the detail, the changelog keeps the digest. Purpose:
      know what changed lately and exactly when; spot files that went stale.
- [ ] `.specs/README.md` — the taxonomy: `docs/` = system description (how it works,
      present tense) · `.specs/adr/` = decisions (why; immutable, numbered, status lifecycle)
      · `.specs/plan/` = work (what/order; checkboxes are the board) ·
      `.specs/workflow.md` = process (how we work) · root `CHANGELOG.md` = history (what/
      when) · `skills/` = recipes (how to do recurring work). Boundary rule: one fact, one
      home; no status docs.
- [ ] Naming enforcement: the mold (`<Noun>Port`, `<Verb><Object>Usecase`, driving
      `Endpoint`/`Consumer`, driven `<Technology><Noun>`, PascalCase per class, no
      dot-suffixed files) mapped against `docs/glossary.md`; wireable parts become ESLint
      file-naming rules, the rest a review checklist.
- [ ] `skills/` (generic directory): `add-capability`, `add-trigger-kind`, `add-view`,
      `add-extension`, `write-adr`, `compact-changelog` — step-by-step recipes referencing
      docs, never restating them. Skills are the delivery mechanism for dynamic data.
- [ ] Glossary cross-check: every noun used in AGENTS.md / workflow / skills exists in
      `docs/glossary.md` or is added in the same change.
- [ ] Doc-sync gate (tunable): pre-commit or CI — a commit touching `packages/*/src`
      requires a `CHANGELOG.md` update or a `[no-changelog]` marker in the commit body.
- [ ] `.specs/adr/README.md`: numbering, status values (Proposed/Accepted/Superseded),
      template snippet, index of 0001–0008.
- [ ] Dry run: implement one trivial slice (`system.ping` fact type + test) following only
      the written rules — including a changelog entry and a constants-only AGENTS.md — then
      run the rot-check and doc-sync gates against it and fix whatever confused. The rules
      are tested by using them.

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
