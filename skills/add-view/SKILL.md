---

name: add-view
description: Contribute a React view to the shell — layout contract, semantic tokens, jsdom test.
---

# Add a view

1. Read `docs/ui-shell.md`: the fixed frame (surface tabs, sidebar, content, footer,
   inspector drawer) and how views are contributed by extensions.
2. Choose the region. A product view is a `workspace` surface: a tab, with optional
   `sidebar` and `footer`. A view that inspects the engine is `inspector`. Give it an
   `icon` from `VIEW_ICON_NAMES`.
3. Implement the view as a React component in the contributing extension (or in
   `packages/ui` when several extensions share it). Style with semantic tokens only —
   a component that names a primitive breaks the mode switch.
4. New color pairs must satisfy WCAG 2.2 AA: run `make contrast`.
5. Tests: colocated component tests in the jsdom project
   (`pnpm exec vitest run --project ui`).
6. Run `make verify`. Sync `docs/` and add the changelog entry unless the commit body
   carries the marker.
