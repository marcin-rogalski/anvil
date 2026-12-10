# 0022. Extensions contribute tools to a core registry

- Date: 2026-12-10
- Status: Accepted

## Context

An MCP server's tools exist only while its connection lives: the client lists them at
runtime, and the listing can change, fail or vanish between turns. A tool call arriving as
a fact — `session.toolCalls` from the chat loop, or a direct input — carried its own
routing table: every name mapped to a server, a tool and a class. The table was data the
flow recorded, but `mcp.handleToolCalls` read it as authority, so a caller-shaped fact
could point a call at a server or tool the model never saw, and a server that died left
stale routes answering to names nothing backed any more.

The core needs one place that says which tool names exist right now, who contributed them,
and where they route.

## Decision

1. **The core holds a tool registry: a map from a tool name to a tool contribution.** A
   contribution carries the name a call resolves by, the coordinates of the server's tool,
   its description and input schema, and the trust class recorded from the saved server
   entry. The registry is a core port with an in-memory adapter; the composition root
   owns the one instance.

2. **Extensions contribute at runtime through the call context.** `ctx.registerTool`,
   `ctx.unregisterTool` and `ctx.getTool` reach the registry; the context door stamps the
   contributing extension on every contribution, so the core can later withdraw by owner.
   A manifest declares capabilities because they are fixed; tools are discovered, so they
   are not manifest contributions.

3. **Registering a name replaces what it held.** The capability registry refuses a
   duplicate; the tool registry does not, because a server's listing legitimately
   re-contributes the same name every time the client aggregates it.

4. **The registry is the authority a call routes by.** `mcp.handleToolCalls` resolves
   each call name through `ctx.getTool` and reads the coordinates from the contribution.
   The routing table stays what `mcp.toolDefinitions` answers and what the flow records,
   but nothing routes by it. The saved server entry still decides the class: a
   contribution's trust class records what the entry said at aggregation time, never what
   a caller claims.

5. **Withdrawal follows the contributor.** The client withdraws a server's tools when the
   server is disabled, fails to answer or leaves the settings, tracking the names it
   contributed per server. Unloading an extension withdraws every tool stamped with its
   id. An unknown name unregisters silently: withdrawal runs on paths that do not know
   what was contributed.

## Consequences

- A call can only reach a tool the client aggregated from a server's own listing in this
  process; a fact that names anything else fails with "no route for tool".
- A dead server's tools stop resolving as soon as the client sees the failure, instead of
  answering to stale routes.
- Any extension can contribute tools; the MCP client is the first, not the only.

## Alternatives considered

- **Manifest-declared tools.** Rejected: a server's tool list is discovered per
  connection, not fixed at install; a declaration would need re-approval on every
  upstream change.
- **The routing table as routing authority.** Rejected: it is caller-shaped data; the
  table's own definition said it was never a decision, and the code disagreed.
- **Reusing the capability registry.** Rejected: a tool is not callable on its own —
  the client executes it over a transport — and the registry's duplicate refusal and
  manifest-driven withdrawal fit neither the re-listing cycle nor runtime contribution.
- **Withdrawing on connection close instead of per contributor.** Rejected: connections
  are lazily rebuilt and shared; the contributor knows which names it added, the
  connection knows neither.
