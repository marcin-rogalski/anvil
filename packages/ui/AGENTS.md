# packages/ui

Shared components and the design system: `tokens.css` (primitives → semantic →
component layers) and the components that compose them.

## Boundaries

- Components style with semantic tokens only (`--anvil-*` roles); a component that
  names a primitive (`--anvil-gray-900`) breaks the mode switch and fails the contrast
  gate's premise.
- The shell layout contract — left menu, content region, optional footer — is
  `docs/ui-shell.md`; a view is a React contribution by that contract.
- New color pairs must satisfy WCAG 2.2 AA: `make contrast`.

## Tests

Component tests are colocated and run in the jsdom project:
`pnpm exec vitest run --project ui`.
