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

The settings section "MCP servers" is the panel: list, add, edit, remove, enable, and a
check that connects to every enabled server. It reads and writes the settings over the same
IPC the shell's own forms use, so the save usecase owns validation and its rejection reason
is the only error the panel shows.

## The client backend

Two capabilities carry the protocol (ADR-0019): `mcp.listTools` connects to the enabled
servers and answers the tools each offers; `mcp.callTool` calls one tool of one server.
Both live in the extension module, which hand-writes the JSON-RPC subset — the initialize
handshake, cursor-paginated `tools/list` and `tools/call` — over stdio (newline-delimited
JSON in a child process) and streamable HTTP (one POST per message, JSON or SSE back, with
the `mcp-session-id` header carried once the server hands it out).

Connections are cached per server and rebuilt when the entry changes; a server that is
removed, disabled or edited loses its connection. Every connection ends in a fact —
`mcp.server.connected` or `mcp.server.failed`, recorded once per change of state — and
every tool call records `mcp.tool.called`, however it ended. The trust class is not
enforced in `mcp.callTool`: a call this capability receives runs. Enforcement belongs to
the routing capability below.

## Routing the calls

`mcp.handleToolCalls` takes the calls a reply ended with and the routing table, and answers
one result per call. The saved server entry decides the trust class — the routing table is
flow data, never the decision, so a shaped table cannot unlock a gated server. A `free`
server's tool runs at once and records `mcp.tool.called`; a `gated` server's becomes a
pending approval carrying the call frozen as `{ serverId, tool, arguments, callId }`, and
the result answers `pending` with the approval id. A gate refusal means the gate does not
hold the operation, and the call runs as a free one. A call with no route, or whose server
is disabled or gone, fails with a reason and touches nothing.

## The injection into the chat

`mcp.toolDefinitions` answers the OpenAI-shaped tool definitions of the enabled servers,
and the `chat.prompt` flow carries them to `provider.startReply`, which sends them with the
completion request. A definition's name carries its server (`serverId--tool`), and the
capability answers a routing table mapping every name back to its server, its tool and its
trust class — the table, not the name, is what a later tool call routes by. A server that
cannot answer contributes no tools; the turn runs without them and the connection fact says
why. With no servers registered the request carries no `tools` at all, and the chat behaves
as before.

## What lands next

The rest of the tool loop (ADR-0020): a turn re-sends itself once its calls are answered,
tool exchanges land in the session and render inline in the thread, and an approved call
resumes through a flow over the decision facts. This doc grows with it.
