# 12. A view names a system icon; it does not carry its own glyph

- Date: 2026-12-07
- Status: Accepted

## Context

ADR-0011 gives every surface `menu: {label, icon}` but leaves open what an icon is. The views
shipped with an emoji `menuIcon`. Emoji render in the platform's colour font: they ignore the
theme, so they turn into bright blobs in the high-contrast mode. They also differ between
macOS versions and sit badly beside the stroke icons the frame draws. The accepted
surface-shell mock (`.specs/design/`) replaced them with named system icons.

## Decision

A view contribution's `icon` names one of `VIEW_ICON_NAMES`, a closed list that `@anvil/sdk`
exports. The manifest schema and `defineView` both refuse any other value. The shell draws
the named icon from `@anvil/ui`. The renderer passes the sdk's name type into the design
system's `IconName`, so a name the design system cannot draw fails the typecheck. The
`menuIcon` key is retired. The view schema is not strict, so a manifest that still carries
it parses, the key is dropped, and that view shows no icon.

## Consequences

- Every icon follows the theme, including high contrast, because it is a `currentColor`
  stroke.
- An extension author picks from a short list and cannot bring a custom glyph. Adding a name
  takes a change to the sdk and to the design system together.
- No released extension breaks: the retired key is ignored, not refused.

## Alternatives considered

- **Keep emoji `menuIcon`.** It contradicts the accepted mock, and emoji cannot follow the
  theme.
- **`menuIcon` accepting a name or an emoji.** That gives two ways to say one thing, and the
  emoji path keeps the theme problem.
- **An SVG path in the manifest.** It allows any glyph, but the shell would render markup an
  extension supplied, and nothing could hold the visual language together.
