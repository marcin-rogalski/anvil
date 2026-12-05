# Flows

A flow is **data**: a trigger, a list of nodes, and edges between them. The flow engine
executes flows; the designer (`docs/ui-shell.md`) edits them; MCP exposes them to agents.
Nothing in the engine knows a canvas exists — the designer is a view over the same documents
every other surface reads. Versioning of these documents is ADR-0004.

## The document

```ts
interface Flow {
  id: string
  name: string
  trigger: Trigger                       // docs/triggers.md — event | http | cron | once | manual
  nodes: FlowNode[]
  edges: FlowEdge[]
}

interface FlowNode {
  id: string
  capability: string                     // capability id, e.g. "context.build"
  binding?: string                       // dynamic binding: capability id resolved from this
                                         // expression over incoming data (e.g. "$input.modelRef")
  params?: Record<string, unknown>       // validated against the capability's input schema
  provides?: string[]                    // blackboard keys this node provides
  consumes?: string[]                    // blackboard keys this node reads
}

interface FlowEdge {
  from: { node: string; output?: string }
  to: { node: string; input: string }
}
```

Edges carry the primary data between nodes; the blackboard
(`docs/capabilities.md`) carries lazily-resolved run state. A node's declared `provides` /
`consumes` are validated against the graph before the run starts.

**Dynamic binding** is what makes one flow serve many providers: the `provider.chat` node's
capability id is resolved *at runtime* from a value on an edge or in `params`. The engine
looks the id up in the registry per run. Fixed-id and dynamically-bound nodes coexist in the
same flow.

## Execution

`StartFlowRunUsecase` is the only way a run begins:

1. A trigger matches (driving adapter) or a surface invokes the flow manually (UI/MCP).
2. The engine opens a **run**: fresh `traceId`, a `flow.run.started` fact carrying
   `{ flowId, revisionId }` — the pointer that makes every run reproducible against its
   exact flow shape.
3. Nodes execute in dependency order. Each node: validate input against the capability's
   schema → invoke → validate output → append node facts (`node.finished` / `node.failed`)
   under the run's trace.
4. Edges deliver validated outputs as the next nodes' inputs. Type checking happens at
   design time in the editor and again at runtime at the gate.
5. Terminal: `flow.run.completed` or `flow.run.failed`. The log explorer renders any trace
   as a waterfall — observability for complex workflows falls out of the trace fields, with
   no extra instrumentation.

**Cancellation** is first-class: a `critical`-priority interrupt or a user stop cancels the
run — `AbortSignal` propagates into the running capability, the run fact closes as
`flow.run.cancelled` with the last completed node recorded. Flows never hang a run silently.

**Errors.** A failing node fails the run by default; a node may declare an error edge (or
retry policy) for recoverable steps. Failures are facts — the log always shows why a run
ended, including which capability rejected and why.

## Shipped flows

Extensions may ship flows as part of their package (data, not code). The assistant extension
ships `agent.turn`; a schedules extension ships its rule flows. Installing an extension
therefore installs its workflows — registered into the flow store, subject to the same
approval gate as the extension itself.

## Versioning: content-addressed revisions

Flows are configuration, but they are versioned like commits (ADR-0004):

- Every save writes an **immutable revision**: the full flow JSON, its id being the
  SHA-256 of the canonical content. Stored behind `FlowStorePort`
  (`SqliteFlowStore` adapter) — append-only, never rewritten.
- The log carries **pointers only**: `flow.run.started { flowId, revisionId }`. Flow bodies
  never enter the log, so log size is untouched by flow history, and any past run resolves
  to the exact shape that ran. Reproduction and revert are both satisfied by the same
  mechanism.
- **Revert** writes the old shape *as a new head revision*; history is never destroyed.
- **Status**: revisions are `active` or `proposed`. Flows authored by an agent (via MCP)
  arrive as `proposed` and require human approval to become `active` — Monday's "everything
  the agent creates starts disabled", applied to workflows. A `proposed` revision's trigger
  is not registered; it cannot fire.
- The `FlowStorePort` keeps git as a drop-in backend if distribution or branching ever
  matters; nothing in v1 needs it.
