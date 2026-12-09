# 0019. MCP client: an extension that hand-writes the protocol subset

- Date: 2026-12-09
- Status: Accepted

## Context

Anvil is an MCP **server** (ADR-0007): every driving port has an MCP surface, and agents
drive the app through them. The missing half is Anvil as an MCP **client** — a common place
to manage external MCP servers, to inject their tools into a context, for example a chat
session, and to let the agent call them during a turn.

Three facts already in the repo constrain the shape:

- Everything above the core is a plugin. An extension's module imports `@anvil/sdk` and
  nothing else; its view may also import `@anvil/ui`. The boundary gate is deferred
  (ADR-0010), so the invariant is carried by review.
- The driven client to an external service already lives in an extension: `omlx-provider`
  speaks the model server's API with plain `fetch` and a hand-written SSE reader. The core
  names no vendor and no external service.
- The core bundles `@modelcontextprotocol/sdk` for the server endpoint. A client needs the
  other half of the same protocol.

And one cultural fact: the approval gate treats agent-originated change as proposed, not
executed. A tool call the _model_ makes to a _third-party_ server inside a human-initiated
chat turn is agent-originated in every way that matters.

## Decision

1. **The client lives in a new extension, `mcp-client`.** It owns the server registry, the
   connections and the tool calls. The core names no MCP client and no vendor; the client
   switches off with the extension like everything else above the core.

2. **The extension hand-writes the protocol subset it needs and does not depend on
   `@modelcontextprotocol/sdk`.** The subset is the initialize handshake, `tools/list` and
   `tools/call` over JSON-RPC 2.0. Wire tests pin the subset against recorded exchanges, so
   the drift the SDK would carry instead lands on tests we own.

3. **Two transports: stdio and streamable HTTP.** stdio spawns the server as a child
   process and speaks newline-delimited JSON-RPC over its pipes; streamable HTTP posts
   JSON-RPC to the server's URL and reads the JSON or SSE response. The legacy SSE transport
   is out: servers that speak only it are not supported. Server-to-client requests —
   sampling, elicitation, roots — are unanswered with method-not-found.

4. **Server config is the extension's settings contribution.** One entry per server: name,
   transport, command, args and env for stdio, URL and headers for HTTP, an enabled flag,
   and a trust class. Credentials in headers or env are stored like any other setting and
   masked in the view.

5. **Trust is configuration and gating fails closed.** Each entry carries a class — `free`
   or `gated` — set by the person registering the server, defaulting to `gated`. A call to a
   free server runs inside the turn. A call to a gated server becomes a pending approval
   carrying the tool name and arguments, and runs when the decision arrives; how the waiting
   turn resumes is the tool loop's flow design, not this record's. Every call, free or gated,
   is recorded as a fact, so the audit trail covers all external traffic.

## Consequences

- **Positive**: the import invariant survives; the core stays domain-agnostic; the client is
  toggleable; every external call leaves a fact; the approval culture extends to third-party
  code without a new mechanism.
- **Negative**: the hand-written subset is ours to maintain — spec drift lands on us, pinned
  by wire tests. A gated call makes its turn wait on a person; that is the point, but it is
  latency by design.
- **Negative**: servers speaking only the legacy SSE transport, or needing server-to-client
  requests, are out of scope until a later record says otherwise.

## Alternatives considered

- **Depend on `@modelcontextprotocol/sdk` in the extension** — rejected: it breaks the
  import invariant for convenience, and the SDK drags a dependency tree every install of the
  extension carries. The needed subset is three methods.
- **The client in the core behind a driven port** — rejected: driven clients to external
  services live in extensions (the omlx precedent); an always-on client in the core
  contradicts the plugin model.
- **Record-only gating — every call runs, facts only** — the cheaper alternative; the owner
  chose pending approval over it on 2026-12-09, because a prompt-injected model could reach a
  third party's write tools with no human in the loop, which is the failure the gate exists
  for.
- **Gate every call uniformly, no trust class** — rejected: a trusted read-only server would
  be as slow as an untrusted one, and the culture already says classes are configuration.
- **Support the legacy SSE transport** — rejected: deprecated in the MCP spec; streamable
  HTTP covers remote servers.
