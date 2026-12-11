# Epic 29 — Tool sources

**Phase**: F product
**Depends on**: 28
**Delivers**: the first tool sources on the directory — the clock, the terminal and the web
search — and the current time injected into the context, so the model knows "now" without
a call.

## Starting point

Epic 28 builds the directory and the engine; this epic fills it. The owner asked for three
sources and asked whether injecting the time into the prompt is a good idea. It is: the
injection answers "now" for free on every turn, with no round trip, and it does not replace
the clock — the clock stays for on-demand and zone queries, and as the reference source for
the directory.

## The shape

```
 context.build  + one line: the current time with its zone
 directory      clock (manifest) · terminal (manifest) · web search (manifest)
                mcp-client (runtime, epic 26)
 executeTool    free runs; gated proposes
```

- **Time injection**: one line in the ContextPlan, never a tool call. The model answers
  "what time is it" without spending a round trip on it.
- **clock**: a manifest tool over a `clock.currentTime` capability with an optional zone.
- **terminal**: a capability that runs a shell command; gated by default; the approval
  shows the command.
- **web search**: a google search capability plus page content built with markitdown,
  which the omlx stack exposes. Gated by default: the class is configuration the owner
  sets, and the owner's word on 2026-12-10 is gated.

## Tasks

- [x] context: the current time rides into the ContextPlan as one line
- [x] clock extension: manifest tool plus capability, optional zone
- [x] terminal extension: run-a-command capability, gated by default
- [x] web search extension: google search plus markitdown page content through the omlx
      stack; gated by default; both stubbed in tests
- [x] tests: unit per capability; e2e that a manifest tool lists and executes; the
      web-search journey against loopback stubs, never the network
- [x] docs: glossary, a tools doc, changelog

## Acceptance

- The ContextPlan carries one line of current time; a turn answers "what time is it"
  without a tool call.
- The clock tool lists and executes; the terminal tool waits on Approvals; the web search
  works against stubs.
- `make verify` green; no test reaches the network.

## Out of scope

- Per-source health, retries and policies; tool marketplaces; OAuth.
- The directory and the engine: epic 28.

## Follow-ups (from the 2026-12-11 audit)

- Grants contradict the capability self-defence (pre-existing, inherited): a session or
  always grant exempts the operation at the gate, but the gated capability still requires
  its own decision proof for the call — so a second call with different arguments after
  "Approve in this session" fails without a re-prompt, and only exact replays of approved
  arguments run. Fail-closed, not a safety hole; mcp.callTool carries the same
  contradiction. The root sits in the approval/gate layer and wants its own epic.
- `runInShell` kills the shell, not the process tree: children a command backgrounded
  outlive the timeout or flood kill. A process-group kill (`detached: true` plus
  `kill(-pid)`) would be tighter.
- The terminal and websearch test mocks answer `listFacts` without honouring the query's
  types, order and limit; every wrong-query failure mode is fail-closed, but the context
  mock already mirrors the real store and these should for symmetry.
- `mcp.callTool`'s source check lacks the forged-source test the terminal and websearch
  now carry — the same gap, one extension over.
