---

name: write-adr
description: Record a significant, contested decision — trigger check, template, index, changelog.
---

# Write an ADR

1. Check the trigger first (`.specs/workflow.md`, "ADR triggers"): the choice must be
   significant, contested, and inherited by later epics. Local details and style are
   docs material, not records.
2. Take the next number: list `.specs/adr/` and add one to the highest.
3. Copy the template from `.specs/adr/README.md`. Status is `Accepted` only when the
   owner decided; otherwise `Proposed`.
4. Write the alternatives that lost, with the reason each lost. A record without
   alternatives is a memo, not a decision.
5. Add the record to the index in `.specs/adr/README.md` and to `CHANGELOG.md`.
6. Later reversals never edit the old record: write a new ADR that supersedes it and
   names its predecessor.
