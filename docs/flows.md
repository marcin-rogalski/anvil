# Flows

A flow is **data**: a trigger, a list of nodes, and edges between them. The flow engine
executes flows; the designer (`docs/ui-shell.md`) edits them; MCP exposes them to agents.
Nothing in the engine knows a canvas exists — the designer is a view over the same documents
every other surface reads. Versioning of these documents is ADR-0004.

## The document

```ts
interface Flow {
  id: string;
  name: string;
  description?: string; // what the flow is for, in the owner's words
  trigger: Trigger; // docs/triggers.md — event | http | cron | once | manual
  nodes: FlowNode[];
  edges: FlowEdge[];
}

interface FlowNode {
  id: string;
  capability?: string; // fixed capability id, e.g. "sessions.start"
  binding?: string; // dynamic binding: capability id resolved from this
  // expression over incoming data (e.g. "$input.modelRef")
  // exactly one of capability | binding per node
  params?: Record<string, unknown>; // validated against the capability's input schema
  provides?: string[]; // blackboard keys this node provides
  consumes?: string[]; // blackboard keys this node reads
  onError?: 'retry' | 'errorEdge'; // what a failing node does before the run fails
}

interface FlowEdge {
  from: { node: string; output?: string };
  to: { node: string; input: string };
}
```

Edges carry the primary data between nodes; the blackboard
(`docs/capabilities.md`) carries lazily-resolved run state. A node's declared `provides` /
`consumes` are validated against the graph before the run starts, and an edge's types are
checked against the capability schemas by one shared comparison — the designer refuses an
incompatible connection when it is drawn, and the same check runs on every save and inside
every run, so a design-time refusal and a runtime failure cannot drift apart.

**Dynamic binding** is what makes one flow serve many targets: a node's capability id is
resolved _at runtime_ from a value on an edge or in `params`. The engine
looks the id up in the registry per run. Fixed-id and dynamically-bound nodes coexist in the
same flow.

## Execution

`StartFlowRunUsecase` is the only way a run begins:

1. A trigger matches (driving adapter) or a surface invokes the flow manually (UI/MCP).
2. The engine opens a **run**: fresh `traceId`, a `flow.run.started` fact carrying
   `{ flowId, revisionId, runId }` — the pointer that makes every run reproducible against
   its exact flow shape, and the id a cancellation can reach.
3. The graph is validated **after** the run is open: an unsound graph (dangling edge, unknown
   capability, cycle) fails as `flow.run.failed` under a started run, so the waterfall always
   tells the whole story — no failure happens without a trace.
4. Nodes execute in dependency order. Each node: resolve its capability (fixed id, or a
   binding over the incoming data / the triggering fact) → invoke through the capability gate
   (input validation, permissions, output validation — the same door manual invocations use)
   → `node.started` / `node.finished` / `node.failed` bracket the invocation under the run's
   trace.
5. Edges deliver the producing node's output — or one named field of it — under the field the
   edge names; a node with no inbound edge receives its `params` alone. The shared
   `findEdgeTypeProblem` comparison is the type check at design time, at save and at run
   start; the gate's input validation stays the last authority at invocation.
6. Terminal: `flow.run.completed`, `flow.run.failed` or `flow.run.cancelled`. The log
   explorer renders any trace as a waterfall — observability for complex workflows falls out
   of the trace fields, with no extra instrumentation.

**Cancellation** is first-class: `CancelRunUsecase` fires the run's `AbortSignal`; the engine
observes it at node boundaries and closes the run as `flow.run.cancelled` carrying the reason
and the last completed node. A long invocation observes the same signal through its call
context. The `critical`-priority interrupt path (epic 15) reuses the same usecase. Flows never
hang a run silently.

**Errors.** A failing node fails the run. A node may declare `onError`:

- `"retry"` — the invocation is retried up to three attempts with a 100 ms backoff. Only the
  invocation retries: an unresolvable binding fails at once, since retrying a deterministic
  failure changes nothing.
- `"errorEdge"` — parsed and validated, but routing to an alternative node is not executable
  yet; such a node fails with an explicit "error edges are not executable yet" message.

Failures are facts — the log always shows why a run ended, including which capability
rejected and why.

## Shipped flows

Extensions may ship flows as part of their package (data, not code). The chat UI extension
ships the `chat.prompt` flow and its siblings; a schedules extension will ship its rule flows.
Installing an extension therefore installs its workflows — registered into the flow store,
subject to the same approval gate as the extension itself.

## Versioning: content-addressed revisions

Flows are configuration, but they are versioned like commits (ADR-0004):

- Every save that changes content writes an **immutable revision**: the full flow JSON, its
  id being the SHA-256 of the canonical content. A re-save of identical content is a no-op —
  the revision already exists and the head does not move. Stored behind `FlowStorePort`
  (`SqliteFlowStore` adapter) — append-only, never rewritten.
- The log carries **pointers only**: every management action (`flow.saved`, `flow.activated`,
  `flow.reverted`, `flow.deactivated`) and every run (`flow.run.started { flowId,
  revisionId }`) records the revision pointer. Flow bodies never enter the log, so log size
  is untouched by flow history, and any past run resolves to the exact shape that ran.
  Reproduction and revert are both satisfied by the same mechanism.
- The **head** (`flowId → revisionId, status`) is the flow's current shape; a save that
  changes content moves it. **Revert** points it back at an older revision — content-
  addressing means the old shape already has its revision, so history is never destroyed.
  The head takes the target revision's status: reverting to a `proposed` shape parks the
  flow until that shape is activated.
- **Status**: revisions are `active` or `proposed`. Flows authored by an agent arrive as
  `proposed` and the head moves to them — Monday's "everything the agent creates starts
  disabled", applied to workflows. A `proposed` revision's trigger is not registered; it
  cannot fire. Activating one routes through the approval gate (`docs/mcp.md`): an agent
  origin becomes a pending proposal a human decides in the Approvals view, which renders the
  revision diff; a human origin executes. Deactivation marks the head `inactive`.
- The `FlowStorePort` keeps git as a drop-in backend if distribution or branching ever
  matters; nothing in v1 needs it.

## Review: one diff, two doors

`diffFlows` (`@anvil/sdk`) is the only definition of what changed between two revisions:
the Approvals view and the flow designer both render it, so a proposal never gets two
answers about what a decision would change.

The designer reviews a proposal in context. A proposed head carries a notice; Review
proposal opens the pending `flowRevision` approval — origin, requested and expiry, and the
diff against the newest revision still marked active, the document the engine runs today.
Approve and reject route through `approvals.decide`, the same door the Approvals view uses;
a decision closes the review and reopens the flow from a fresh listing, so the notice
disappearing is the feedback.
