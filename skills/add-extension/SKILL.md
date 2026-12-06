---

name: add-extension
description: Scaffold a new extension — manifest contract, sdk-only imports, vitest project, contract test.
---

# Add an extension

1. Read `docs/capabilities.md` and `extensions/AGENTS.md`: an extension is a manifest
   plus capabilities, views and optional shipped flows. There are no extension kinds.
2. Scaffold the package under `extensions/`: manifest first (id, api version,
   capabilities, views), then the code behind them.
3. Import `@anvil/sdk` and nothing else in the module; view code the renderer bundles
   may also import `@anvil/ui`. No `@anvil/core`, no sibling extension — the boundary
   is review-enforced until a revisit trigger fires (ADR-0010).
4. The commit that first adds runtime code adds the package to the root
   `vitest.config.ts` projects in the same change.
5. Tests: capability contract tests colocated in the package, against the real adapter.
6. Run `make verify`. Sync `docs/` and add the changelog entry unless the commit body
   carries the marker.
