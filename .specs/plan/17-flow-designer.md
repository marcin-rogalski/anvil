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
- [ ] Tests: schema-comparison helper unit matrix (compatible/incompatible/partial);
      edge-validation behavior in canvas (component tests); trigger-form per kind; diff
      correctness on seeded revision pairs; e2e journey — create flow from palette →
      configure nodes → wire edges → save → run now → waterfall shows the run
- [x] Performance smoke: 200-node flow document renders and pans (canvas virtualization if
      needed — decision recorded: not needed at 200 nodes, the smoke proves it; the spec's
      header carries the decision and the day virtualization becomes a proposal)
- [ ] Docs: designer documented as a view (no special status); the diff/review workflow
      described in `docs/flows.md`

## Acceptance

- A non-trivial flow (event trigger → two capabilities → dynamic-bound provider node) is
  built entirely on the canvas, saved, run, and inspected as a waterfall — no file editing.
- Incompatible edges cannot be created; the reason is shown; the same check fails the run
  at runtime (shared-helper test proves one definition).
- An agent-proposed revision is reviewable in the designer with a diff, and approvable
  through the gate.
- E2e journey green against a built app.
