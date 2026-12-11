# Epic 28 — Tools leave the core

**Phase**: F product
**Depends on**: 07, 16, 24, 26
**Delivers**: the tool directory in the context extension, a chat engine that runs the
turn, MCP as a plain source, and a core stripped of the registry and given one generic
invoke door. ADR-0024 records the decision and supersedes ADR-0022.

## Starting point

The owner's words: "Why would a core have it? Id remove it. Tools should be registered in
context … and the chat response loop", and later: "we could build a chat extension — a
rightfull backend for the chat that gets context, session or whatever and the provider and
does the call, the loop, the response". Epic 26 shipped the MCP half: servers, discovery,
injection, the loop, the gating. This epic moves the loop out of mcp-client and out of the
core, and keeps every guarantee ADR-0022 made: one authority for routing, withdrawal by
owner, the saved entry deciding the class.

## The shape

```
 sources — clock, terminal, web search, mcp-client
   register name + schema + action + class, at load or at discovery
        |
        v
 context — the tool directory: register / list / execute
   context.build carries the definitions into the ContextPlan
   executeTool: free runs the action; gated proposes, answers pending
        |
        v
 chat engine (chat.engine) — the turn: send, loop, respond
   pulls context, sessions, provider; consumes approval.decided to resume
        |
        v
 chat-ui — view and facts only
```

- The core loses the registry and gains `ctx.invokeCapability`, because a capability must
  reach another capability and flows cannot branch on a runtime name.
- One owner for definitions and execution, so the two cannot drift.
- MCP keeps the protocol and the server entries; it loses the loop and the routing table.

## Tasks

- [x] ADR-0024: tools leave the core; context holds the directory; a chat engine runs the
      turn — Accepted, supersedes 0022, amends 0020's owner
- [x] core: delete `ToolRegistryPort`, `InMemoryToolRegistry`, the three `ctx` tool methods
      and the withdraw-on-unload purge; add `invokeCapability` to the call context and wire
      it in the composition root — the core names no tool; the only `registerTool` left is
      the MCP SDK server's own method in `McpEndpoint`, not the registry
- [x] context: the directory — manifest tool contributions, `context.registerTool` for
      runtime sources, `context.listToolDefinitions`, `context.executeTool`; stamp by owner,
      withdraw by owner; a gated execute proposes an approval and answers pending — the
      resume is proven by the decision fact, the frozen arguments run, the action receives
      its extras fixed and the call's arguments under `arguments`, and declarations enter
      only from a core-emitted loaded fact
- [x] context: `context.build` carries the definitions into the ContextPlan
- [x] chat engine extension (`chat.engine`): move the turn flows out of chat-ui — prompt,
      tool loop, resume on decision, stop; it pulls context, sessions and provider; the
      journey specs pass through the new owners
- [x] chat-ui: view and facts only
- [x] mcp-client: dismantle `mcp.toolDefinitions`, `mcp.handleToolCalls`,
      `mcp.resumeToolCall` and the routing table; register discovered tools into the
      directory; expose the call action; the saved server entry still decides the class.
      `mcp.listTools` keeps connecting and reporting but loses its registry aggregation —
      `aggregateTools`/`withdrawServerTools`/`contributedNames` go with the three ctx tool
      methods, or the list throws at runtime (the extensions are JS; typecheck will not
      catch it)
- [x] mcp-client: sync the directory when the shell warms the extension back up and when
      its settings save — the server entries decide what the directory carries
- [x] core: the revalidate-unload path must tell the directory (a lifecycle fact), or the
      directory keeps serving a tool whose extension was unloaded under it — revalidate now
      emits `extension.disabled` after it unloads, the same fact the disable path emits, so
      the context's withdraw flows hear it
- [x] tests: unit for the directory — register, list, execute, gated pending, withdraw by
      owner; the e2e MCP and approval journeys stay green through the new owners — the
      journeys needed two repairs: the log explorer's first page holds the oldest hundred,
      so the fact assertions filter the log by type; and the designer's flow list ellipsizes
      a long flow id instead of overflowing the panel (the frame walk caught it)
- [x] docs: the glossary rewrite (the tool registry becomes the context's directory, the
      routing table retires, the loop's owner moves), the mcp-client doc, the chat doc;
      ADR-0024 gains the fact-driven resume and the one subject; changelog

## Acceptance

- The core names no tool: no `registerTool` / `getTool` remains in `packages/core`; the
  invoke door exists and is wired.
- A free server tool runs inside the turn and a gated one waits on Approvals and resumes,
  unchanged from today's behaviour.
- A manifest-declared tool of a built-in extension lists and executes; the definitions ride
  in the ContextPlan.
- chat-ui renders; it runs nothing.
- `make verify` green; no test reaches the network.

## Out of scope

- Concrete tool sources — the clock, the terminal, the web search and the time injection:
  epic 29.
- Tools as flows; per-source health, retries and policies; OAuth.
- The MCP server side (epic 16), untouched.
- A depth bound on the invoke door (a cycle between two capabilities recurses without
  limit); the extension packages carry no tsconfig, so their tests are never typechecked.
  Both predate this epic; neither blocks it.
- The Approvals view's opacity: with the one subject, every gated tool row reads the same,
  and a human cannot see the tool or its arguments before deciding. The fix carries a safe
  summary into the approval DTO the way `preferenceChanges` does — a cross-cutting shape
  change the single-subject design made necessary, but not one this epic introduced alone
  (the old rows were opaque too). Tracked for the approvals surface, not here.
- The turn can start before a settings-save sync finishes: the first turn after a save may
  see the pre-save directory. No corruption, the next turn recovers; the docs must say so
  rather than promise the directory is always current.
- An extension approved before `anvil.context` still misses its declared-tool registration
  on a first boot (the context flow does not exist yet); the approval reorder fixed the
  extension's own flows. Latent until an extension declares tools — epic 29 must compensate
  (re-emit loaded once the context is up) or the directory must read declarations at load.
- A declared tool whose extras carry an `arguments` key loses it to the call's arguments
  bag; no target today. Rename or reserve the key if one appears.
- Disabling an extension deactivates its flows and re-enabling does not reactivate them:
  flow status is persisted and re-saving identical content is a noop, revisions being
  content-addressed. Pre-existing, but the directory's withdraw flows and the mcp sync flows
  lean on it silently — after an `anvil.context` disable→enable, an `extension.disabled` fact
  is emitted and nothing withdraws. A real fix must restore each flow's pre-disable status
  without reviving a flow a person deactivated on purpose, and the store does not record which
  flows a disable took down, so it wants a decision of its own (an ADR), not a patch here.
- A resume proves the decision by tool name and arguments, not by the action behind the name.
  The owner may re-register its own name with a different action between proposal and resume,
  and the resume then runs the new action under the frozen arguments. The owner is trusted with
  its own tool and the window is narrow, so this is a consistency gap, not an escalation; if it
  ever matters, freeze the action's capability id into the snapshot and compare on resume.
- Two concurrent `handleFor` calls on one uncached server can both connect, and the second
  `connections.set` overwrites the first record, orphaning that stdio child. Pre-existing and
  `handleFor` is untouched by this epic; syncs serialize but `mcp.listTools`/`mcp.callTool` do
  not. A per-server connection promise would close it.
