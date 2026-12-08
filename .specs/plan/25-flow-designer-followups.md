# Epic 25 — Flow designer follow-ups

**Phase**: F product
**Depends on**: 23
**Delivers**: the two minor defects the epic-23 merge audit left open, each with a test that
fails without its fix.

## Tasks

- [ ] start dot: the start card's derived dot takes the pointer and refuses a drawn link with
      "the connection points at a node that is not on the canvas"; it should take no pointer, or
      refuse with that start links are derived (`FlowCanvas.tsx`, `connections.ts`)
- [ ] drag positions: Save remounts the canvas (`key={opened.revisionId}`) and drops the
      hand-dragged positions; they should survive a save within the session
      (`FlowDesignerView.tsx`)

## Acceptance

- Each fix covered by a unit or journey test that fails with the fix reverted.
- `make verify` green.
