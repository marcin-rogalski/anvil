# The MCP client

Anvil is an MCP server (docs/mcp.md); the client is the other half: external MCP servers
join Anvil from here, and their tools enter the context directory as plain sources. The
`mcp-client` extension owns the whole half — ADR-0019 records why it is an extension and
why the protocol subset is hand-written, and ADR-0024 why the client keeps no loop and no
routing table.

## The servers

A server is one entry in the extension's settings: name, transport, an enabled flag and a
trust class. Two transports, `stdio` and streamable `http`; the legacy SSE transport and
server-to-client requests are out of scope. Credentials ride in `env` and `headers`: they
are stored like any other setting and the list never shows them.

The trust class is configuration, never a prompt: `free` servers' tool calls run inside the
turn, `gated` servers' become pending approvals carrying the tool name and arguments, and
a new entry defaults to `gated` — the approval config's culture, one level out.

## The management panel

The settings section "MCP servers" is the panel: list, add, edit, remove, enable, and a
check that connects to every enabled server. It reads and writes the settings over the same
IPC the shell's own forms use, so the save usecase owns validation and its rejection reason
is the only error the panel shows.

## The client backend

Three capabilities carry the protocol (ADR-0019): `mcp.listTools` connects to the enabled
servers and answers the tools each offers; `mcp.syncTools` syncs the directory with what
they list; `mcp.callTool` calls one tool of one server. All three live in the extension
module, which hand-writes the JSON-RPC subset — the initialize handshake, cursor-paginated
`tools/list` and `tools/call` — over stdio (newline-delimited JSON in a child process) and
streamable HTTP (one POST per message, JSON or SSE back, with the `mcp-session-id` header
carried once the server hands it out).

Connections are cached per server and swept when the entry changes; a server that is
removed, disabled or edited loses its connection. Every connection ends in a fact —
`mcp.server.connected` or `mcp.server.failed`, recorded once per change of state — and
every tool call records `mcp.tool.called`, however it ended.

`mcp.callTool` is the directory's action, not a door of its own. It accepts a call only
from the context directory, and refuses a server whose saved entry is missing or disabled:
the saved entry still decides whether the server may run at all, even mid-sync. The trust
class is not enforced here — the directory gated the call before it arrived, and a call
that did not come through it skipped the gate.

## The directory

The client is a plain source of tools (ADR-0024). Sync — when the shell warms the
extension back up, and when its settings save — registers every tool the enabled servers
list into the context directory under `serverId--tool`: the action is `mcp.callTool` with
the server and the tool as its fixed extras, and the trust class comes from the saved
entry. Names the servers no longer list are withdrawn. Syncs run one at a time, so two
interleaving syncs cannot withdraw names one just registered.

The directory is the only door to a server tool. `context.build` carries its definitions
into the plan, and `context.executeTool` routes the turn's calls through it: a free
server's tool runs at once and records `mcp.tool.called`; a gated server's becomes a
pending approval carrying the call frozen as `{ name, arguments, correlation }` plus the
session coordinates it belongs to, and the decision resumes it through the same door. A
server that cannot answer contributes no tools; the turn runs without them and the
connection fact says why. With no servers registered the request carries no `tools` at
all, and the chat behaves as before.

## The tool loop

The loop does not live here: the chat engine runs the turn and routes the reply's calls
through the directory (docs/chat-extensions.md). The client's part is the action — when
the directory routes a call to `mcp.callTool`, the saved entry decides whether the server
runs, and the result records `mcp.tool.called` however it ended.
