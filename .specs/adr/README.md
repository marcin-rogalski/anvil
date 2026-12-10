# Architecture decision records

Numbered records of the decisions that shape the system. A record is accepted once the
owner decides; after that only its status line may change. Reversing a decision means a
new ADR that supersedes the old one and says why.

## Status values

- `Proposed` — written, awaiting the owner's decision
- `Accepted` — decided and in force
- `Superseded by ADR-<n>` — replaced; the old record stays for the argument it preserves

## Template

```md
# <n>. <Title, one line>

- Date: <YYYY-MM-DD>
- Status: <Proposed | Accepted | Superseded by ADR-<n>>

## Context

## Decision

## Consequences

## Alternatives considered
```

## Index

| #    | Title                                                                          | Status   |
| ---- | ------------------------------------------------------------------------------ | -------- |
| 0001 | Electron over Tauri for v1                                                     | Accepted |
| 0002 | Hexagonal architecture with a domain-agnostic core                             | Accepted |
| 0003 | SQLite as the single store                                                     | Accepted |
| 0004 | Content-addressed append-only flow revisions                                   | Accepted |
| 0005 | Streaming via a stream registry with start/terminal facts                      | Accepted |
| 0006 | Unified trigger model: triggers are driving adapters                           | Accepted |
| 0007 | MCP parity: every driving port has an MCP surface                              | Accepted |
| 0008 | One zod schema per capability: the single source of truth                      | Accepted |
| 0009 | The desktop shell lives at the repository root `src/`                          | Accepted |
| 0010 | Lint on TypeScript 7 via Biome; boundary gate deferred                         | Accepted |
| 0011 | Shell frame: tabs, per-surface slots, inspector drawer                         | Accepted |
| 0012 | A view names a system icon, not its own glyph                                  | Accepted |
| 0013 | The manifest is the one source of a view's label and placement                 | Proposed |
| 0014 | App preferences live in core and announce each change as a fact                | Accepted |
| 0015 | A view's layout state lives in the renderer, keyed by the view                 | Accepted |
| 0016 | The flow designer is a workspace surface                                       | Accepted |
| 0017 | A capability feeds its own extension's views                                   | Accepted |
| 0018 | Sessions are facts; fork and resume replay them                                | Accepted |
| 0019 | MCP client: an extension that hand-writes the protocol subset                  | Accepted |
| 0020 | The tool loop iterates through facts; proposals gain a surface                 | Accepted |
| 0021 | Grants exempt gated operations from the gate's proposals                       | Accepted |
| 0022 | Extensions contribute tools to a core registry                                 | Accepted |
| 0024 | Tools leave the core: context holds the directory, a chat engine runs the turn | Accepted |
