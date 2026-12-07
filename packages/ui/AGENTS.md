# packages/ui

Shared components and the design system. Tokens live in `src/tokens/` —
`primitives.css` (raw palette), `semantic.css` (named roles, one scope per
theme mode), `component.css` (bindings) — with `src/tokens.css` as the entry
the shell imports once. `ThemeProvider` switches modes by setting
`data-theme` on the document element.

## Boundaries

- Components style with semantic tokens only (`--anvil-*` roles); a component
  that names a primitive (`--anvil-gray-900`) breaks the mode switch. The rule
  is enforced by `.scripts/check-token-boundary.mjs`, wired into `make lint`.
- The shell frame contract — header, surface tabs, sidebar, content and footer slots — is
  `docs/ui-shell.md`; a view is a React contribution by that contract.
- New color pairs must satisfy WCAG 2.2 AA in every mode: `make contrast`.
  Adding a role that carries text or a component boundary means adding its
  pair to `.scripts/check-contrast.mjs`.

## Tests

Component tests are colocated and run in the jsdom project:
`pnpm exec vitest run --project ui`.
