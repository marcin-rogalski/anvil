# 16. The flow designer is a workspace surface

- Date: 2026-12-08
- Status: Accepted

## Context

ADR-0011 calls the flow designer devtools, beside the log explorer, approvals and the
extension registry. It parks all four in the inspector drawer and keeps them out of the tab
strip, so that a product built on the core owns its own navigation.

Epic 23 rebuilds the designer as an editor with three columns: a toolbox, the canvas and
an inspector of its own. They need about 840px. The drawer opens at 440px and can be
dragged to three quarters of the window, so the editor would open cramped every time and
stack its columns at the drawer's usual width.

The designer also differs from the other three. The log, approvals and the registry show
what the engine did or holds. The designer is where a person writes the flows the product
runs: it is authoring, not introspection.

## Decision

The flow designer declares `region: workspace`. It is a tab in the strip and fills the
content area. It contributes no sidebar, so the shell shows no sidebar column beside it;
its toolbox and inspector are its own columns, sized and kept by the designer (ADR-0015).

The rest of ADR-0011 stands. The log explorer, approvals and the extension registry stay
in the inspector drawer, and an engine view that only shows state never takes a tab.

## Consequences

- With no other workspace surface, the window opens on the designer, not on an empty
  content area.
- A product built on the core shows a Flow designer tab. A product that should not let
  people write flows turns the flow designer extension off, and the tab goes with it.
- The designer's columns get the content area's width. Its stacked layout below 640px
  stays, for a narrow window.

## Alternatives considered

- **An inspector view that can expand over the content area.** It keeps ADR-0011 whole,
  and the designer still gets the room. It lost because the drawer would need a second,
  full-surface mode that only the designer uses. The designer would also sit two steps
  away, behind the drawer and the expand control, though it is where flows are written.
- **Keep the designer in the drawer and let it open wide.** It costs the least. It lost
  because the drawer stops at three quarters of the window and dims everything behind it,
  so the editor never has the whole surface.
