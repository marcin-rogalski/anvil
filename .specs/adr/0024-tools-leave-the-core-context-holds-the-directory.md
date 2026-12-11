# 0024. Tools leave the core: context holds the directory, a chat engine runs the turn

- Date: 2026-12-10
- Status: Accepted

Supersedes 0022; amends the owner of 0020. Number skips 0023, which epic 27 holds in its
unmerged worktree.

## Context

ADR-0022 put the tool registry in the core so routing had one authority. It solved the
caller-shaped-fact problem, but it left the core owning a chat concept, and the registry
had exactly one writer and one reader, both inside mcp-client: the client aggregated the
discovered server tools, and `mcp.handleToolCalls` routed calls through `ctx.getTool`. The
core's only other job was withdrawing by owner when an extension unloaded.

Meanwhile the turn loop — send, call tools, repeat — lived in chat-ui's flows, mixing the
view with the engine, and the MCP protocol client ended up owning the loop. Tools that are
not MCP's — a clock, a terminal, a web search — had no honest home.

The product owner rejected both placements on 2026-12-10: the core should not name tools,
and MCP should not own the loop.

## Decision

1. **The core loses the tool registry.** `ToolRegistryPort`, its in-memory adapter,
   `ctx.registerTool` / `ctx.unregisterTool` / `ctx.getTool` and the withdraw-on-unload
   purge go. In their place the call context gains one generic door:
   `ctx.invokeCapability(id, input)`. A capability must be able to run another capability;
   today only the flow engine and the IPC boundary can, and flows cannot branch on a
   runtime name. The door carries no tool concept.

2. **The context extension holds the tool directory**: a map from tool name to a
   contribution — description, input schema, the action to run, the trust class, and the
   contributing extension. Fixed tools are declared in the manifest (name, description,
   capability id); discovered tools register at runtime through `context.registerTool`.
   The door stamps the contributing extension and withdrawal follows the owner, keeping
   ADR-0022's guarantees in a new home.

3. **The directory is the one owner of definitions and execution.** `context.build` carries
   the definitions into the ContextPlan; `context.executeTool` runs a call — a free tool
   runs through its registered action, a gated tool proposes an approval and answers
   pending. Definitions and execution cannot drift because they sit together.

4. **A chat engine extension runs the turn.** It pulls context for the message, sessions
   for history and the provider for the model call; it loops until the model stops and
   consumes the approval decision to resume a pending call. chat-ui keeps the view and the
   facts. ADR-0020's mechanism — the loop iterates through facts — is unchanged; only its
   owner moves.

5. **MCP becomes a plain source.** mcp-client registers each discovered server tool into
   the directory and exposes the call action the directory points at. `mcp.toolDefinitions`,
   `mcp.handleToolCalls`, `mcp.resumeToolCall` and the routing table are dismantled. The
   saved server entry still decides the trust class.

## Consequences

- The core names neither tools nor the chat; the only new core surface is the invoke door.
- Any extension can be a tool source — MCP, a clock, a terminal — through the same
  registration path.
- A caller-shaped fact still cannot point a call elsewhere: execution resolves by name
  through the directory, and the door stamps the contributor.
- The MCP journeys keep passing through facts; the resume flows move to the chat engine.

## Amendment — what the implementation converged on

Two details the decision left open settled during the epic's build:

- **The resume is fact-driven.** The three resume flows fire on `approval.approved`,
  `approval.rejected` and `approval.expired`, filtered to `context.executeTool` operations.
  `context.executeTool` accepts a resume only from a fact the gate itself emitted — source
  `approval`, the frozen payload's name matching the tool — and runs the frozen arguments
  and nothing else. The action receives its fixed extras at the top of its input and the
  call's own arguments under `arguments`, so the call cannot point the action elsewhere.

- **One subject for every gated tool.** Every gated call proposes under the single subject
  `{ kind: 'operation', operationId: 'context.executeTool' }`, the tool and its arguments
  riding in the frozen payload. A grant therefore attaches to the operation, not the tool:
  an always grant covers every gated tool until the preference changes. The cost is known
  and tracked: every row in the Approvals view reads the same, and a person cannot see the
  tool or its arguments before deciding. The fix carries a safe summary into the approval
  DTO the way `preferenceChanges` does — a cross-cutting shape change for the approvals
  surface, which the single-subject design made necessary but did not introduce alone.

## Alternatives considered

- **Keep the core registry (0022).** Rejected: the core owns a chat concept for one
  extension's benefit, and MCP kept the loop.
- **A dedicated tools extension.** The right shape if the directory grows: per-source
  health, retries, policies. Rejected for now as one more package for the same job; the
  registration shape is data, so splitting the directory out later is mechanical.
- **Context holds the directory and the loop.** Rejected: context would stop meaning "what
  the model sees" and become the engine.
- **chat-ui keeps owning everything.** Rejected: view and engine are already mixed, and
  that mixing is the problem.
- **Tools as first-class flows.** Rejected: a tool call needs dynamic dispatch by name and
  flows cannot branch; a fact round-trip would add parts without adding a rule.
