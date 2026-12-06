---

name: compact-changelog
description: Compact aged or oversized CHANGELOG.md sections into a digest; git keeps the detail.
---

# Compact the changelog

1. Read `CHANGELOG.md`. A section is compacted when it is older than three months or
   when its month block outgrows the digest (`.specs/workflow.md`, "Changelog rule").
2. Replace each compacted section with one summarized block under its month: keep every
   decision, gate, reversal and user-visible behavior; drop per-commit narration. One to
   three lines per kept item.
3. Verify nothing was lost silently: every sha mentioned in the compacted section is
   reachable from `git log`, and each kept item traces to at least one of them.
4. Add a one-line changelog entry naming the compacted month, then `make verify`
   (the format gate covers markdown).
