# 2. Hexagonal architecture with a domain-agnostic core

- Date: 2026-12-05
- Status: Accepted

## Context

Anvil is meant to be "a core for anything we want to build with it". Monday demonstrated
both halves of this lesson: its hexagonal discipline (ports, usecases, eslint-plugin-
boundaries) was the healthiest part of the codebase, and its violation — core-adjacent code
inferring behavior from model-name strings, context assembled in three layers none of which
had the full picture — was the most expensive part.

The owner's directive for Anvil: no first-class domain concepts; keep the core small and
easy so modules can be fixed and rearranged during implementation.

## Decision

- **Hexagonal throughout**: `domain` (types + invariants, no I/O) ← `application` (ports +
  usecases + services) ← `infrastructure` (driving/driven adapters + dtos). Ports split by
  direction (`ports/usecases/` driving, `ports/adapters/` driven); composition root split
  three ways. Dependency direction enforced mechanically by eslint-plugin-boundaries.
- **The core's vocabulary is exactly**: Fact (event), Source, Flow, Trigger, Capability,
  View, Revision, Stream, Settings. Words like chat, provider, model, agent, memory,
  schedule are _not_ core concepts — they are extensions composed of capabilities.
- The canonical mapping: **triggers are driving adapters, flows are the application layer
  and domain, capabilities are the implementations** (see `docs/architecture.md`).

## Consequences

- **Positive**: adding "chat" or "a temperature bridge" never touches the core; the core
  stays small enough to rearrange while implementing — the stated goal.
- **Positive**: mechanical enforcement means drift shows up as a lint error in CI, not as an
  audit finding months later.
- **Positive**: every surface (IPC, MCP, webhooks, scheduler) is a driving adapter over the
  same usecases, so MCP parity (ADR-0007) falls out structurally instead of being maintained.
- **Negative**: indirection everywhere — a trivial feature costs a port, a usecase, an
  adapter. Accepted: the project's value is the seams, not the shortcuts.
- **Negative**: domain-agnosticism means core code cannot lean on convenient domain
  assumptions (e.g. "a message is always text"); payloads are opaque JSON with per-type
  schemas owned by extensions.

## Alternatives considered

- **Feature-sliced core with first-class concepts** (chat/model/memory in the core) —
  rejected: bloats the core, hard-codes Monday's domain into the foundation, and makes
  "rearrange while implementing" impossible without migrations.
- **Microkernel with a plugin bus but no layering discipline** — rejected: Monday's audit
  showed undeclared coupling (three copies of `isSubspaceModel`, four thread projections)
  is the real cost; layering + boundaries is what prevents it.
- **Event-sourcing purism (commands/events split in the domain)** — rejected for v1: one
  durable record type (facts) keeps the model small; a command/event split can be layered
  onto the log later without migration if ever needed.
