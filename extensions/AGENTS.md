# extensions/

Working, committed extensions. Each package here is an extension: manifest plus
capabilities, views and optional shipped flows — there are no extension kinds, and the
whole taxonomy is the manifest contract in `docs/capabilities.md`.

## Boundaries

- An extension's module imports `@anvil/sdk` and nothing else: no `@anvil/core`, no
  other extension. Its view code — the renderer bundles it, the main process never
  loads it — may also import the `@anvil/ui` design system. The boundary is
  review-enforced until a revisit trigger fires: ADR-0010.
- A new extension starts from the `add-extension` skill in `skills/`.

## Tests

An extension's capability tests are colocated in its own package; the root vitest
projects must gain an entry for the package in the same commit that adds runtime code.
