# Epic 21 — Shell hardening

**Phase**: F product
**Depends on**: 20
**Delivers**: the gaps the epic 20 audit left in the frame closed: keyboard-complete inspector
tabs, a shipped surface with a sidebar so the sidebar swap runs end to end, the pinned gear
proven under overflow, one source for each duplicated rule, and an e2e gate that installs
Electron once before its workers start.

## Tasks

- [x] e2e gate: `.scripts/e2e.mjs` resolves the Electron binary once before Playwright starts
      its workers, so parallel workers stop racing its lazy download; a fresh worktree's
      first `make e2e` passes with no manual copy
- [x] inspector tabs: `Tabs` follows the WAI-ARIA tabs pattern: roving tabindex, arrow,
      Home and End keys, and the selected tab linked to the one panel it shows; the drawer
      labels its panel
- [x] chat threads: the chat surface declares a sidebar listing its threads from the log,
      with a new-thread action; the selected thread drives the content, as the mock shows
- [x] e2e: switching from chat to a surface without a sidebar swaps sidebar and content
      together and leaves no gutter
- [x] e2e: with more surfaces than the strip fits, the strip scrolls and the Settings gear
      stays pinned and clickable at its end
- [x] approval prompt: "Later" stops tracking an approval once it is no longer pending, so
      the set never grows past the pending list
- [x] one shortcut limit: `SurfaceTabs` and the shell's shortcut matcher read one exported
      constant
- [x] one source for a view's label and placement: the manifest alone carries `title`,
      `order`, `icon` and `region`; `defineView` takes the id and the components (ADR-0013)
- [x] tests: unit for the tabs keyboard and the threads sidebar; the two e2e journeys
      above
- [x] docs: `docs/ui-shell.md` and the add-view recipe updated for the tabs pattern, the
      chat sidebar and where a view's label and placement are declared

## Acceptance

- A fresh worktree runs `make e2e` green on its first try.
- The inspector's tabs are operable by keyboard alone, and a screen reader hears each tab
  name its panel.
- Chat shows its threads in the sidebar; switching to a surface with none removes the
  sidebar and its gutter, proven end to end.
- The Settings gear stays visible and clickable while the strip scrolls, proven end to end.
- `make verify` green.
