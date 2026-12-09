# The MCP client

Anvil is an MCP server (docs/mcp.md); the client is the other half: external MCP servers
join Anvil from here, and their tools reach the agent. The `mcp-client` extension owns the
whole half — ADR-0019 records why it is an extension and why the protocol subset is
hand-written.

## The servers

A server is one entry in the extension's settings: name, transport, an enabled flag and a
trust class. Two transports, `stdio` and streamable `http`; the legacy SSE transport and
server-to-client requests are out of scope. Credentials ride in `env` and `headers`: they
are stored like any other setting and the list never shows them.

The trust class is configuration, never a prompt: `free` servers' tool calls run inside the
turn, `gated` servers' become pending approvals carrying the tool name and arguments, and
a new entry defaults to `gated` — the approval config's culture, one level out.

## The management panel

The settings section "MCP servers" is the panel: list, add, edit, remove, enable. It reads
and writes the settings over the same IPC the shell's own forms use, so the save usecase
owns validation and its rejection reason is the only error the panel shows.

## What lands next

The client backend — connections, tool discovery and `callTool` — and the chat injection
that carries the enabled servers' tools into a conversation, are the epic's remaining
tasks; this doc grows with them.
