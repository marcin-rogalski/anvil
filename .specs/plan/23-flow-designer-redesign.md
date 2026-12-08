# Epic 23 — Flow designer redesign

**Phase**: F product
**Depends on**: 17, 20, 22
**Delivers**: the flow designer as the design canvas draws it (`make canvas`, the flow designer
page): the canvas as the full background, the flows list and the toolbox-and-inspector panel
as framed surfaces floating over it. Nodes are the design's cards, links are
drawn and moved by pointer, and the toolbox drags onto the canvas by pointer. The page's
components are the reference; this epic moves them into the extension's real view.

## Decisions taken with the owner

- A start edge is derived, not stored: the start links to every step with no inputs, as
  the engine already hands the trigger's payload to every step. It cannot be moved or deleted.
- Revision history is hidden for now; it returns in a later epic.
- Column widths and whether the inspector is open persist across restarts, one setting for
  every flow.
- The designer is a workspace tab with the whole content area, not a view in the
  inspector drawer (ADR-0016).
- The canvas is the full background and the panels float over it: the flows list on the left,
  one panel on the right carrying the toolbox and the inspector, one tab each; a pencil per
  list row edits the flow's name and description in a modal.

## Tasks

- [x] ADR: where a view's layout state persists — the app preferences of ADR-0014, or a
      store an extension owns — and how the designer reads and writes it
- [x] flow description: an optional `description` on the flow document, saved as a revision
      like the name; documents without one stay valid
- [x] home: the list of flows with search and each row's Edit; the inspector shows the
      selected flow's status, trigger and Edit, then its name and description; a
      double-click edits too
- [x] placement: the designer is a workspace tab (ADR-0016); the canvas page draws it as
      the main surface
- [x] editor frame: back to the list, the flow's name, Run now and Save in the header;
      toolbox, canvas and inspector columns; history hidden
- [x] columns: each side column resizes by its inner edge, by pointer or arrow keys, while
      the canvas keeps its room; the inspector opens and closes only from the header
      toggle, its close button or Escape, and swipes as the extensions sheet does; widths
      and the open state persist per the ADR
- [x] layout pivot: the list moves to the shell's left menu and the canvas becomes the
      background; one floating panel on the right carries the toolbox and the inspector, one
      tab each, resizing by its inner edge; a pencil per list row edits the flow's name and
      description in a modal
- [x] node card: the design's start, step and end cards; a node with more than one field a
      side folds them into one dot a side and unfolds; derived start links
- [x] links by pointer: an empty dot draws a link, a linked dot moves its links or removes
      them when dropped away, holding a linked output for a second draws one more; an input
      takes one link; a link is selectable and Delete or Backspace removes it; every landing
      runs the typed-edge check and a refused one shows its reason
- [x] framing: the canvas becomes the full background; the flows list becomes a framed panel
      floating over its left edge, the flow's trigger bar and run status move to a strip above
      the canvas, and the fit keeps the graph clear of the list
- [ ] toolbox: menu items are node cards with a grip and drag onto the canvas by pointer,
      creating the node with default params, where native drag and drop is not used
- [ ] inspector: a selected step shows its parameter form, binding and provides/consumes;
      the start shows the trigger editor; nothing selected shows an empty state; fields
      rest quiet and show a border on hover and focus
- [ ] proposals and runs: place the proposed-revision review and the run's trace in the new
      layout, decided on the design canvas first
- [ ] tests: unit for every new part; the e2e journey builds a flow from empty by pointer
      only, saves, runs and opens the trace
- [ ] docs: `docs/ui-shell.md` flow designer section, the canvas page's open decisions
      settled or carried, and the changelog

## Acceptance

- The real designer matches the canvas page, in every theme.
- A flow is built from empty by pointer alone, saved, run and inspected.
- An incompatible link is refused with its reason, at design time as at run time.
- Column widths and the inspector's state hold after the app restarts.
- `make verify` green.

## Out of scope

- Saved node positions: the document has none, and the canvas lays nodes out by depth.
- Revision history in the new layout.
