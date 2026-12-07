---

name: add-view
description: Contribute a React view to the shell — layout contract, semantic tokens, jsdom test.
---

# Add a view

1. Read `docs/ui-shell.md`: the fixed frame (surface tabs, sidebar, content, footer,
   inspector drawer) and how views are contributed by extensions.
2. Declare the view in the manifest contribution: `title`, `order`, an `icon` from
   `VIEW_ICON_NAMES`, and the region. A product view is a `workspace` surface: a tab. A
   view that inspects the engine is `inspector`. The manifest is the only place these
   live (ADR-0013).
3. Export `defineView({ id, component })` from the extension's `./view` entry, with the
   contribution's `id`. A workspace surface may add a `sidebar` and a `footer`.
4. To contribute a settings section, declare it in the manifest's `contributions.settings`
   (`id`, `title`, `order`, optional `icon`) and pair it in `defineView` with
   `settings: { id, component }`. The shell renders the component; an extension that
   contributes a section without one gets the generic schema→form on its settings schema.
5. Implement the view as a React component in the contributing extension (or in
   `packages/ui` when several extensions share it). Style with semantic tokens only —
   a component that names a primitive breaks the mode switch.
6. New color pairs must satisfy WCAG 2.2 AA: run `make contrast`.
7. Tests: colocated component tests in the jsdom project
   (`pnpm exec vitest run --project ui`).
8. Run `make verify`. Sync `docs/` and add the changelog entry unless the commit body
   carries the marker.
