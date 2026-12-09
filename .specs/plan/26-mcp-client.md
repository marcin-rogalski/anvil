# Epic 26 — MCP client

**Phase**: F product
**Depends on**: 10, 15, 22, 24
**Delivers**: a common place to manage external MCP servers, and their tools inside the
agent's context. The `mcp-client` extension registers servers (stdio or streamable HTTP),
discovers their tools and shows them in a management view; the chat injects the enabled
servers' tools into the conversation and the model calls them during a turn — a free
server's call runs at once, a gated server's waits for the approval. The core names none of
it.

## Starting point

The person's aim: "bring other MCP servers into the project — a common place to manage them
from which we would be able to inject mcp to a context for example and allow agent to call
it." Anvil is already an MCP server (epic 16); this is the other half. ADR-0019 records the
shape: the client in an extension, a hand-written protocol subset, two transports, trust
classes with fail-closed gating. Its status is Proposed — the owner's decision on the
gating question is the one input this epic waits for.

## The shape

```
 mcp-client                                the chat side (epic 24)
 ├─ settings: the server entries —        ├─ the turn's plan carries the enabled
 │   name, transport, command+args+env    │   servers' tool definitions
 │   or url+headers, enabled, class       ├─ provider.startReply sends them along
 ├─ view: the list, add/edit/remove,      ├─ the model's tool call routes to
 │   enable, connection state, tools      │   mcp-client: free runs at once,
 ├─ capabilities: listServers, listTools, │   gated becomes a pending approval
 │   callTool                             └─ the result feeds back; the turn ends
 └─ facts: connection and call state         when the model stops calling
```

- **The extension owns the client.** Driven clients to external services live in extensions
  (the omlx precedent); the core stays domain-agnostic and names no MCP client.
- **The protocol subset is hand-written.** Initialize, `tools/list`, `tools/call` over
  JSON-RPC 2.0; wire tests pin the subset against recorded exchanges.
- **Flows keep their shape.** No conditional branching: what the enabled servers offer is
  data the capabilities answer with, and the runtime decision — run a call or propose it —
  lives inside `mcp-client`. How the chat flows behave while `mcp-client` is disabled is
  the tool loop task's question, not this plan's.
- **Trust is configuration.** The class sits on the server entry, set by the person
  registering it, defaulting to gated — the approval config's culture, one level out.

## Tasks

- [x] ADR: where the client lives, the config, the transports, the gating — ADR-0019,
      shipped in bb3599b, Proposed pending the owner's decision on the gating question
- [x] plan file: this file, with the checkboxes as the board, shipped in 8d5ceb4
- [x] mcp-client extension: the manifest, the settings contributions for server entries,
      and the management view — list, add, edit, remove, enable, connection state, the tools
      each server offers, shipped in 796f22a and the backend commit
- [x] client backend: the connection lifecycle for stdio and streamable HTTP, the
      initialize handshake, tool discovery, `callTool` execution, and the facts that record
      connection and call state
- [x] injection: the enabled servers' tool definitions ride the conversation, and the
      omlx provider carries them in the completion request
- [x] tool loop: the model's tool calls route to `mcp-client` inside the turn; a free call
      runs and feeds its result back, a gated call becomes a pending approval and runs when the
      decision arrives; the view shows the tool activity — shipped in 3b9e34f, 75ab3c5,
      311e122, f77ef8e, 80ee08c, f88dc8b, 8f2a35a, e5e12f4 and 1793ad8
- [x] tests: unit for every capability and the protocol subset; e2e against a stub MCP
      server — never the network — covering discovery, a free call inside a turn, and a gated
      call waiting on the approval — `tests/e2e/mcp-tool-loop.spec.ts`, against the loopback
      stubs, the gated journey decided through the Approvals view
- [x] docs: the MCP client doc, the glossary entries for the new nouns, changelog —
      `docs/mcp-client.md` carries the loop, the glossary pins server entry, trust class,
      routing table, tool hop and tool loop

## Acceptance

- One view manages every external server: add one over stdio and one over streamable HTTP,
  enable, disable, remove; the connection state and the tools each offers are visible.
- A chat turn calls a free server's tool and weaves the result into the reply; a gated
  server's call waits on Approvals and runs when the decision arrives.
- Every external call leaves a fact, free or gated.
- Removing the servers removes the tools: with none registered, the chat behaves as before.
- `make verify` green; no test reaches the network.

## Out of scope

- The MCP server (epic 16) and its parity gate: untouched.
- The legacy SSE transport; server-to-client requests (sampling, elicitation, roots); MCP
  resources and prompts — tools only.
- Browser-based auth (OAuth) for servers; headers and env carry the credentials in v1.
- Injecting MCP tools into flows outside the chat.
- Moving `McpEndpoint` into an extension.
