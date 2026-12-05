# 10. Lint on TypeScript 7 via Biome; boundary gate deferred

- Date: 2026-12-05
- Status: Accepted

## Context

Epic 02 planned ESLint 9 flat config with `eslint-plugin-boundaries` (ADR-0002) as the
mechanical boundary gate. The owner directed TypeScript 7. typescript-eslint 8.74 — the
latest release — peers `typescript >=4.8.4 <6.1.0`, so no ESLint parser can read TS 7
sources at all. Biome 2.6 formats and lints without a TS parser dependency and is an order
of magnitude faster at gate sizes (~30 ms on this repo).

## Decision

Biome is the lint and format tool: recommended rules as the gate (`make lint`),
`biome format .` as the format check. The element-boundary rules of ADR-0002 are
**deferred**: Biome's `noRestrictedImports` is a per-module name allowlist, not an
importer-conditional module allowlist, and intra-package direction (domain ←
application ← infrastructure) is inexpressible in it today. Until a revisit trigger
fires, the direction is enforced by review.

Revisit triggers, any one of: typescript-eslint supporting TS ≥ 7.1 (tracking issue
#10940); a Biome rule that conditions on the importing file's element; or the owner
adopting dependency-cruiser as a boundary-only gate.

## Consequences

- **Positive**: one lint tool, one config, gate times in milliseconds; TS 7 kept.
- **Negative**: boundary violations are not caught mechanically until a trigger fires;
  review carries the guarantee in the meantime.
- **Negative**: the epic 02 acceptance example (extension importing `@anvil/core` fails
  lint) does not hold yet; the epic text records the deferral.

## Alternatives considered

- **Keep TypeScript 6 and ESLint + boundaries** — rejected: owner directive is TS 7;
  keeping a second TS version beside the native compiler doubles the toolchain for one
  gate.
- **Biome `noRestrictedImports` overrides** — rejected: wrong semantics (name allowlist
  per module) and not present in the correctness, suspicious or nursery groups of 2.6.
- **dependency-cruiser now** — rejected for this epic: a third tool while the owner's
  directive is consolidation; listed as a revisit trigger instead.
