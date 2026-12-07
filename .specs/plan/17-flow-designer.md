# Epic 17 — Flow designer

**Phase**: E — proof
**Depends on**: 09, 12, 13, 14, 15
**Delivers**: the canvas, working in full: a React Flow (xyflow) editor over flow documents —
node palette from the capability registry, typed-edge validation, schema-driven parameter
forms, trigger editors for all kinds, run-now, waterfall inspection, revision history with
diffs. The designer is a view over the same data every other surface uses; nothing in the
engine knows it exists. Doc: `docs/ui-shell.md`, `docs/flows.md`.

## Tasks

- [x] `extensions/flow-designer`: view registration (epic 14 contract); canvas via
      react-flow; flow list sidebar (search, status filter: active/proposed/inactive)
- [x] Node palette: grouped by capability id namespace; each entry shows description +
      input schema summary (from `CapabilityDescriptor`, epic 07); drag-to-canvas creates a
      node with default params
- [x] Node editing: parameter panel rendered by `SchemaForm` (epic 13) from the bound
      capability's input schema (minus edge-supplied inputs); binding mode toggle for
      dynamic-binding nodes (expression editor with the resolution source documented —
      `$input.*`, `$fact.*`, `$params.*`); provides/consumes editor (blackboard declaration)
- [x] Typed edges: connection attempts validated with the **shared schema-comparison helper**
      (epic 09's runtime check, same module — design-time == runtime, one definition);
      incompatible connection refused with a visible reason; edge labels show the carried
      field; multi-output nodes support named outputs
- [x] Trigger editor: per-kind forms — event (type picker from the type registry + filter
      builder), http (method, path, schema builders for query/headers/body), cron (expression + human-readable preview + next-fires list from the scheduler), once (instant picker),
      manual (none); trigger changes save as a new revision
- [x] Save/revision flow: dirty tracking; save → `ManageFlowUsecase.SaveFlow` (first-party
      path: active head; the designer never writes `proposed` — agent authorship stays
      agent's); revision history panel: list with author/time/status, side-by-side or
      unified diff of two revisions (structured diff over flow documents — nodes/edges/
      trigger, not text lines), revert action (gated per epic 15 class map)
- [x] Run integration: "Run now" (manual trigger via epic 09 usecase); run status live
      during execution (bus subscription over IPC); on completion, open the trace in the
      waterfall (log explorer's renderer, shared component — one definition of "waterfall")
- [x] Proposed-revision review: when an agent saves a flow (epic 16), the designer shows the
      proposal with diff-vs-current-head and the approve/reject actions route through the
      approval gate (epic 15) — the designer is the human's review surface for agent work
- [x] Canvas UX states: empty (no flows), loading, error (invalid document — renders the
      parse failure, never a white screen), read-only (proposed under review)
- [x] Tests: schema-comparison helper unit matrix (compatible/incompatible/partial) —
      `EdgeCompatibility.unit.test.ts`; edge-validation behavior in canvas — pure functions
      (`connections.unit.test.ts`) plus the journey on the real canvas, xyflow having no
      jsdom story (deviation); trigger-form per kind (`TriggerEditor.unit.test.tsx`); diff
      correctness (`FlowDiff.unit.test.ts`); e2e journey — create flow from palette →
      configure nodes → wire edges → save → run now → waterfall shows the run
      (`designer-journey.spec.ts`)
- [x] Performance smoke: 200-node flow document renders and pans (canvas virtualization if
      needed — decision recorded: not needed at 200 nodes, the smoke proves it; the spec's
      header carries the decision and the day virtualization becomes a proposal)
- [x] Docs: designer documented as a view (no special status); the diff/review workflow
      described in `docs/flows.md`

## Acceptance

- A non-trivial flow (event trigger → two capabilities → dynamic-bound provider node) is
  built entirely on the canvas, saved, run, and inspected as a waterfall — no file editing.
- Incompatible edges cannot be created; the reason is shown; the same check fails the run
  at runtime (shared-helper test proves one definition).
- An agent-proposed revision is reviewable in the designer with a diff, and approvable
  through the gate.
- E2e journey green against a built app.

## Deviations

- `$params.*` does not exist in the engine: the plan's node-editing line lists three
  resolution sources, the engine walks `$input.*` and `$fact.*` only. The designer validates
  and documents the two the engine has.
- The event trigger type is free text: the plan asks for a type picker from a type registry,
  and no registry channel exists over IPC, so the trigger editor takes the type as text.
- Cron next-fires are deferred: the scheduler has no forward evaluation to ask. The form
  shows the expression and its human-readable preview.
- Positions are ephemeral: the derived layout places nodes from the graph's shape, and a
  drag is session view state that never enters the document.
- Edge validation is tested as pure functions: `findConnectionProblem` and the shared
  `EdgeCompatibility` matrix carry the behaviour tests. xyflow needs a layout engine jsdom
  does not have, so the canvas itself is proven by the e2e journey, not component tests.
- Revert is ungated: reverting points the head at an existing revision — a human-only repair
  of the designer's own surface. The gate guards activation, not repair.
- The save gate is engine work inside this epic: `SaveFlowUsecase` proposes activation for
  an agent-origin save, so an MCP proposal reaches the approvals review. The boundary is
  unchanged — the core owns the gate — but the change lives in this epic's history.
- Extension-installed flows get no proposal: an install carries no origin, so its save
  executes straight through the gate.
- The designer was unreachable in the built app until its `index.js` shipped: discovery
  classifies a folder without the runtime module as invalid, and the journey e2e caught the
  gap on its first run.
- Moved during the epic: `diffFlows` to `@anvil/sdk` — one definition both review surfaces
  render — and `TraceWaterfall` to `@anvil/ui`, shared by the designer and the log explorer.
