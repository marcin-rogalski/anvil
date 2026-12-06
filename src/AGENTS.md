# src/

The desktop shell and the composition root: Electron main, preload and the React
renderer. ADR-0009 puts the shell at the repo root; `package.json` `main` points at the
built main process.

## Boundaries

- This is the only place that imports `packages/core`'s `infrastructure/`: the
  composition root wires adapters to ports, nothing else does.
- The renderer talks to main only through the preload bridge; no direct node APIs in
  renderer code.
- Shell layout and view registration: `docs/ui-shell.md`.

## Tests

Renderer and main tests are colocated under `src/` and run in the app project:
`pnpm exec vitest run --project app`.
