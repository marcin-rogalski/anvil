---

name: add-view
description: Contribute a React view to the shell — layout contract, semantic tokens, jsdom test.
---

# Add a view

1. Read `docs/ui-shell.md`: the fixed layout (left menu, content region, optional
   footer) and how views are contributed by extensions.
2. Implement the view as a React component in the contributing extension (or in
   `packages/ui` when several extensions share it). Style with semantic tokens only —
   a component that names a primitive breaks the mode switch.
3. New color pairs must satisfy WCAG 2.2 AA: run `make contrast`.
4. Tests: colocated component tests in the jsdom project
   (`pnpm exec vitest run --project ui`).
5. Run `make verify`. Sync `docs/` and add the changelog entry unless the commit body
   carries the marker.
