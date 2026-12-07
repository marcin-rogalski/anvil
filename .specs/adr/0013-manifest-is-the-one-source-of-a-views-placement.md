# 13. The manifest is the one source of a view's label and placement

- Date: 2026-12-07
- Status: Proposed

## Context

A view is two artifacts: the manifest contribution and the `defineView` module the renderer
bundles. Both carried `title`, `order`, `icon` and `region`. The shell reads only the
manifest's copy, because the manifest is what discovery lists and what an approval hashes.
The module's copy was validated and then ignored. The two could disagree, and nothing
noticed: a view could say `region: 'inspector'` in its module and show up as a tab.

## Decision

`defineView` takes the view's `id` and its renderer half only: `component`, and the optional
`sidebar` and `footer`. The `id` stays, because it is how the shell pairs a contribution with
its component. Everything that labels or places the view comes from the manifest
contribution alone: `title`, `order`, `icon`, `region` and `opensWide`.

ADR-0012 still holds: the manifest schema refuses an icon outside the system set. Its
`defineView` check goes, because `defineView` no longer takes an icon.

## Consequences

- An author writes each fact about a view once, and the two halves cannot drift apart.
- `defineView` stops accepting the moved fields, so a module that still passes them fails
  the typecheck. Only first-party views exist to migrate, because the renderer cannot yet
  load an external extension's component.
- A reader of a view module has to open the manifest to see the view's title.

## Alternatives considered

- **Check the module's copy against the manifest at load.** It reports drift instead of
  preventing it, the author still writes every field twice, and the check runs in the
  renderer, which would have to decide what to do with a view that disagrees.
- **Remove `region` only.** It fixes the field the audit named and leaves `title`, `order`
  and `icon` duplicated in the same way.
- **Make the module the source and derive the manifest.** Discovery and approval read the
  manifest without running extension code, so the manifest has to stand on its own.
