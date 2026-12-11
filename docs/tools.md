# Tools

A tool is what a model can call: a definition the plan carries, and an action a call runs.
The tool directory holds them — the context extension's map from a tool name to its entry,
documented in `docs/chat-extensions.md`. This doc is about the sources that fill it, the
classes a call falls under, and how to add one.

## What a tool is

A directory entry carries four things: the definition the model sees (name, description,
input schema), the action a call runs (a capability id, plus extras the action needs), the
trust class, and the owner. One owner holds each name. The definition and the action enter
together and cannot drift: `context.build` carries the definitions into the plan, so what
the model sees and what runs are the same entry.

The action convention: a call's arguments arrive under `arguments`, and the extras the
declaring extension chose sit at the top of the input.

## The sources

Tools enter the directory through three doors, and the core never picks one up on its own.

- **The manifest** — an extension declares its tools under `contributions.tools` in
  `anvil.extension.json`. The core carries the declarations in the `extension.loaded` fact,
  and the directory registers them under the declaring extension. The clock, the terminal
  and the web search ship this way.
- **An MCP server** — the mcp-client extension syncs each enabled server's tools into the
  directory at runtime, under the server entry that owns them (`docs/mcp-client.md`). The
  trust class is the server entry's configuration.
- **Runtime registration** — an extension calls `context.registerTool` and is the
  contributor; a second owner of the name is refused.

## The classes

A free tool's call runs inside the turn. A gated tool's call becomes a pending approval:
the queue carries the tool name and the arguments, and only a human decision runs the call.
The decision fact freezes the arguments, and the resume runs nothing but the frozen call.

The class is a directory-entry property, not the gate's operation class; the two never
decide for each other. The shipped tools: `clock.currentTime` is free, an answer that needs
no trust. `terminal.runCommand` is gated — a command is a channel out. `websearch.search`
and `websearch.fetchPage` are gated — a query or a url is a channel out.

## The self-defence

The directory is not the only door in. A gated capability that is a channel out refuses any
call the log holds no approved decision for: the terminal, the web search and
`mcp.callTool` each read the log for a decision naming their exact tool and the exact
arguments they are about to run, and refuse without one. The invoke surface reaches any
registered capability, and the permission tokens cover no shell and no web call, so the
capability guards itself.

## The catch-up

An extension approved before the context extension existed emits its loaded fact to no
flow, and its tools would never register. The directory catches up: on every loaded fact it
scans the log, takes the latest fact per extension, and registers the tools of the
extensions whose latest fact is a load.

The scan reads through the last `app.started`, the shell's once-per-process marker. A
loaded fact older than it belongs to a dead process, and that process may not even load the
extension now: an extension edited or deleted between boots stays out. With no marker
inside the window, every row is newer than the real last marker, so the window is all this
process.

A withdrawal made at runtime has no fact of its own. The directory remembers the names it
withdrew, and the catch-up skips them, so the next loaded fact does not undo a withdrawal
mid-process. A restart re-declares, as a load always has.

## The time line

The persona carries one line of the current time, in the machine's zone, on every plan — so
a turn answers "what time is it" without spending a round trip on it. The clock tool stays
for on-demand answers and for zones beyond the machine's own.

## Adding a tool

Declare it in the manifest, or register it at runtime, and the recipe walks the whole
extension: `skills/add-extension`.
