# 0020. The chat tool loop iterates through facts, and capabilities can propose

- Date: 2026-12-09
- Status: Accepted

## Context

ADR-0019 decided the gated class: a call to a gated server becomes a pending approval and
runs when the decision arrives, and it left "how the waiting turn resumes" to the tool
loop's design. Two mechanisms the design needs do not exist yet:

- **Capabilities cannot propose.** `RequestApprovalPort` is wired to the MCP endpoint only;
  a capability's context carries the bus, streams, settings and the log — no approval
  surface. The approval culture the MCP surface drives, extensions cannot join.
- **The flow engine is a DAG.** Runs execute a dependency order to completion; nodes cannot
  suspend, graphs cannot cycle. A turn cannot pause mid-node waiting for a human.

And one more fact: the omlx provider reads `delta.content` only. A reply that ends with
`tool_calls` is, to it, a reply that said nothing.

## Decision

1. **The loop iterates through facts, not through a loop.** One model call is one run. When
   a reply ends with tool calls, the turn records the exchange and emits a fact naming the
   calls; a following run routes them, and the model is sent again with the results. The
   iteration continues until a reply ends without tool calls. Termination is the model's;
   every hop is a durable fact, so the waterfall shows the whole loop.

2. **Capabilities gain a proposal surface.** The capability context carries
   `requestApproval` — subject, origin and the payload snapshot — wired to the core's
   `RequestApprovalPort`, the same gate the MCP endpoint drives. An agent-originated
   proposal stays pending until a human decides; nothing about the approval system's
   shape changes.

3. **The provider reports tool calls as a terminal outcome.** The reply stream closes with
   kind `toolCalls` carrying the calls the model asked for, and `provider.awaitReply`
   answers them. The provider parses `delta.tool_calls`; it stays the only place that knows
   the vendor's wire shape.

4. **`mcp-client` routes by the routing table the injection answers.** A capability takes
   the calls and maps each name through the table: a free server's call runs at once, a
   gated server's becomes an `operation` approval under `mcp.callTool`, carrying server id,
   tool name and arguments frozen in the payload snapshot. Every call records its fact, as
   today.

5. **The decision resumes through a flow over the decision facts.** `approval.approved`,
   `approval.rejected` and `approval.expired` trigger a resume run: the approved call
   executes, a rejection or expiry refuses, and the outcome — result or refusal — is
   appended to the session as a tool message and the conversation sent again. The model
   sees why a call did not run.

6. **The conversation thread is the recursive structure.** Sessions store the assistant's
   tool-call exchange and the tool results that follow, and `context.build` renders them
   into the completion request. Every hop deepens the thread: a tool-call message, its
   result or refusal beneath it, nesting as deep as the model keeps calling. The loop's
   state is the log, not a live run; the runtime iterates while the conversation recurses.

7. **The view renders the path inline.** The conversation shows the loop where it happens:
   the tool call, the approval wait and decision, and each result appear in the thread, not
   only in a final answer. The Approvals section stays the global queue; the thread shows
   the same events in place.

## Consequences

- **Positive**: the core gains no suspend mechanism; a gated turn "waits" as a record, and
  the app can close and reopen without losing the loop; the approval culture extends to
  extensions with one new context surface; every hop and every call is auditable. The shape
  is not MCP-specific: the routing table maps names to handlers, so any future tool kind
  rides the same thread and the same gate.
- **Negative**: a gated call spans several runs, so the turn is not one waterfall branch but
  a chain of them; history grows with tool traffic, which the compaction task already
  measures; `requestApproval` is a new obligation on the SDK that every future capability
  author meets.
- **Neutral**: the operation class map stays as it is; per-server operation ids
  (`mcp.<server>.<tool>`) are a later refinement if the class map ever needs to tell one
  server's calls from another's.

## Alternatives considered

- **Suspend and resume inside the flow engine** — rejected: the engine is a DAG by design,
  and suspension would drag run state, timers and cancellation into storage for the one
  feature that needs it.
- **The loop inside the provider capability** — rejected: the provider cannot propose
  approvals or run MCP calls; one vendor's capability would own the turn's control flow.
- **A chat-side pseudo-approval instead of the approval system** — rejected: the owner
  chose the real Approvals card (ADR-0019 decision 5), and a second proposal mechanism is
  the drift the gate exists to prevent.
