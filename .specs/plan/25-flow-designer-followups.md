# Epic 25 — Flow designer and shell follow-ups

**Phase**: F product
**Depends on**: 23
**Delivers**: the two minor defects the epic-23 merge audit left open, each with a test that
fails without its fix; the owner's feedback from testing epic 24 (the designer without its
header strip, auto-arrange, reorderable surface tabs, subtle scrollbars, no sensors
extension); one design system for built-in and extension surfaces (a floating panel for
either edge that can collapse to a button, one list row, one scroll body, tabs floating over
the content, an inspector sheet lifted off the frame); and e2e windows that open off-screen.

## Tasks

- [x] sensors: delete the extension; the webhook e2e and the release smoke load a test-only
      HTTP fixture (`tests/fixtures/extensions/webhook-intake`), and the architecture's
      worked example becomes one chat turn
- [x] scrollbars: thin and trackless app-wide, the thumb showing on hover or focus and always
      in high contrast (`component.css`)
- [x] designer header: drop the strip above the canvas; Run now and Save sit at the bottom
      right under the panel, the notices over the top edge; empty, loading and error states
      stand in the middle of the canvas (`FlowDesignerView.tsx`, `designerLayout.css`)
- [x] auto-arrange: left-to-right and top-to-bottom from the canvas controls, forgetting
      hand-placed cards and fitting the view; the direction is layout state (`FlowCanvas.tsx`)
- [x] surface tabs: drag or `⌥⇧←`/`⌥⇧→` to reorder; the order is shell layout state
      (ADR-0015) and survives a restart (`SurfaceTabs.tsx`, `ShellLayout.tsx`)
- [x] floating panel: `FloatingPanel` in `@anvil/ui`, one panel for the start or end edge of
      a `CanvasSurface`, resizable by its inner edge and optionally collapsing to its icon
      button in the same corner, folding into it unless reduced motion is asked for; the
      designer's list and panel and the chat's sessions and context use it
      (`FloatingPanel.tsx`)
- [x] list: `List`, `ListGroup` and `ListItem` give every list one row: title, meta line,
      leading and trailing marks, actions shown on hover, focus or selection; the flow list
      and the session list use it (`List.tsx`)
- [x] shell tabs and sheet: the surface tabs float over the top of the content; the
      inspector sheet stands past the content on three sides with the footer below it, folds
      on a press outside it but not in the title bar, and leaves the title bar unblurred;
      every scroll body draws through `ScrollArea` (`ShellLayout.tsx`, `shell.css`)
- [x] chat context: the context panel floats and collapses to its button; the stream and the
      composer clear a whole panel on both sides, so the composer never resizes; the empty
      line stands in the middle of the stream (`ChatSurface.tsx`, `chat.css`)
- [x] e2e windows: launch the app's windows off-screen so a test run never steals the screen
- [x] start dot: the start card's derived dot takes the pointer and refuses a drawn link with
      "the connection points at a node that is not on the canvas"; it should take no pointer, or
      refuse with that start links are derived (`FlowCanvas.tsx`, `connections.ts`)
- [x] drag positions: Save remounts the canvas (`key={opened.revisionId}`) and drops the
      hand-dragged positions; they should survive a save within the session
      (`FlowDesignerView.tsx`)

## Acceptance

- Each fix covered by a unit or journey test that fails with the fix reverted.
- `make verify` green.
