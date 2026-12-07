# Epic 20 — Surface shell

**Phase**: F product
**Depends on**: 14, 19
**Delivers**: the system-owned shell frame and the surface contribution contract (ADR-0011):
workspace surfaces as tabs under the header, each surface filling the sidebar, content and
footer slots, the engine moved to an inspector drawer, and approvals surfaced as notifications.

## Tasks

- [x] sdk manifest: a view contribution gains `region` (`workspace` | `inspector`, default
      `workspace`) plus optional `sidebar` and `footer` fields; schema, types and the loader's
      view registration carry them
- [x] design mock accepted: `.specs/design/surface-shell-mock.html` shows every slot, state
      and component this epic builds, in all three themes, with its open questions answered
- [x] design system: the mock's new token roles (chrome, raised, selected, segment,
      attention, frame measures, a mono stack Chromium resolves) and its translation-map
      components land in `@anvil/ui`; the contrast gate covers every pair the mock checks
- [x] shell frame: header, tab strip (horizontal, scrolls on overflow, Settings gear pinned at
      the end), sidebar slot, content slot, footer slot; the flat sidebar is replaced
- [x] surface mounting: the shell mounts the active surface's sidebar, content and footer
      chips; switching tabs swaps sidebar and content together; a surface with no sidebar
      renders no gutter
- [x] inspector drawer: off by default, toggled by a deliberate affordance (toolbar button and
      shortcut); lists the inspector-region views and holds log explorer, approval history,
      flow designer and the extension registry
- [x] approvals as notifications: a pending approval raises the tray state and an in-product
      prompt with a Decide action; the Approvals nav tab is removed and its queue/history move
      to the inspector
- [x] migrate first-party extensions: introspection views declare `region: inspector`, product
      views stay `workspace`; the sidebar shrinks to the active product surface
- [x] tests: unit for the surface contract and slot mounting, e2e walking the frame (tab
      switch swaps sidebar+content, gear opens settings, drawer holds the engine, approval
      prompt appears); contrast gate if tokens move
- [ ] docs: `docs/ui-shell.md` rewritten for the frame; glossary gains "surface" and
      "inspector"

## Acceptance

- Opening the app lands on the first workspace surface; the sidebar shows only the active
  surface's sub-nav, or nothing when it declares none.
- Log, approvals and flows are reachable only through the inspector drawer or an approval
  prompt — never in the tab strip.
- Switching tabs swaps the sidebar and the content together; the Settings gear stays pinned
  while the strip scrolls.
- The footer shows status chips and app-level state, not navigation.
- `make verify` green, with the e2e walk above passing.
