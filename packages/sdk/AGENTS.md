# packages/sdk

The only surface an extension may import: `defineExtension`, `defineCapability`,
blackboard types, fact and signal helpers, stream handles. Message-passing shaped and
versioned (`api: "^1"` in manifests).

## Boundaries

- Imports `@anvil/core` never: the SDK is a contract surface, not a view into the core.
- Runtime shapes land with the extension engine; until then the package is types and
  declarations, and a docblock says so.
- The extension contract itself: `docs/capabilities.md`.

## Tests

Colocated beside the code they test. The sdk has no vitest project of its own yet; the
commit that first adds runtime code adds one to the root `vitest.config.ts` in the same
change.
