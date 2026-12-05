# 1. Electron over Tauri for v1

- Date: 2026-12-05
- Status: Accepted

## Context

Anvil is an extension platform whose extensions are TypeScript files: capabilities, views,
shipped flows, and a schema-driven settings surface. The owner's stack is TypeScript +
React; Tauri and Electron were both on the table, with Electron explicitly acceptable for
v1.

Monday is the cautionary case: a Tauri app (Rust core) whose providers ended up in a
TypeScript sidecar. The audit's central architectural finding was the resulting drift —
two languages, two runtimes, an unversioned wire protocol between them, enum divergence,
magic-string markers as inter-layer protocol, and a release build that could not even locate
its sidecar. Anvil's core requirement — extensions as first-class TS code, loaded, validated,
and rendered by the app — pushes logic into exactly the place Monday's sidecar occupied.

## Decision

Build v1 on **Electron**: TS core in the main process, TS extensions loaded natively, React
renderer, one language and one runtime end to end. Tauri remains a future option, revisited
only if desktop footprint (memory/disk) becomes a real problem.

## Consequences

- **Positive**: no cross-language wire protocol to version or keep in sync; extension
  loading is a dynamic import behind an approval gate, not a process-spawning packaging
  problem; the SDK can stay message-passing shaped without serialization being a daily
  concern; e2e via Playwright drives the real Electron window.
- **Positive**: the hexagon still applies — Electron is "just" the infrastructure layer's
  host; core/engine code has no Electron imports outside `apps/desktop`.
- **Negative**: larger footprint than a Tauri app (Chromium + Node per app); acceptable for
  a personal local core on a 64 GB machine.
- **Negative**: security surface of Node in the main process — mitigated by the approval
  gate, hash pinning, declared permissions, and no sandbox promise in v1 (see
  `docs/capabilities.md`); not eliminated.
- **Accepted risk**: if Anvil ever needs a Rust-grade embedded core, the port/adapter split
  keeps the domain and application layers movable — but that is a rewrite of
  `apps/desktop` + driven adapters, not a no-op.

## Alternatives considered

- **Tauri v2 with a TS sidecar** — rejected: recreates Monday's exact drift (two runtimes,
  wire protocol, packaging fragility) for a footprint win v1 does not need.
- **Tauri v2 with a Rust core and TS extensions** — rejected: extensions are TS; a Rust core
  would mediate every capability call through a bridge, adding the versioned-protocol
  burden Anvil exists to avoid.
- **Neutralino / web-only** — rejected: no mature Node-side extension loading, no tray
  residency story, weaker e2e tooling.
