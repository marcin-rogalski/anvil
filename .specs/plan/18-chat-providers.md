# Epic 18 — Chat & providers

**Phase**: E — proof
**Depends on**: 06, 07, 09–11, 14, 16
**Delivers**: the capstone — the owner's original example, working end-to-end: a chat
extension whose model dropdown is fed by a direct `provider.list_models` invocation; a
prompt send emits `chat.prompt`; the `agent.turn` flow (shipped by the assistant extension)
runs session → context → provider with **dynamic binding on the selected model**; the
provider streams through the stream registry; the view renders live chunks. Plus the first
real context capability proving profile-driven assembly. Nothing in the core knows what
"chat" is — it is all extensions. Docs: `docs/capabilities.md`, `docs/architecture.md`
(walkthrough).

## Tasks

- [ ] `extensions/omlx-provider` (first-party extension): capabilities `provider.list_models`
      (queries the oMLX API, returns models + profiles: context window, capabilities,
      preferences — the ContextProfile as **data**), `provider.describe_models` (profiles for
      the context builder), `provider.chat` (input: ContextPlan + modelRef; opens a stream,
      pushes chunks as signals, emits `stream.completed` with the final text; AbortSignal
      respected; errors → `stream.failed`); settings schema (base URL, defaults) rendered by
      epic 14's settings UI
- [ ] Context capability (first-party, `context.build`): reads the active model's profile
      (via `provider.describe_models`), pulls layers through blackboard getters (log tail via
      query port, session info, optional memory hits), orders layers by stability (cache
      rule: fixed prefix first, variable last), respects the profile budget (window −
      reserved), emits `context.built` with the plan; per-profile toggles (persona on/off,
      notes, RAG) are **settings data** — the per-model switching that Monday could only do
      with string matching, done as configuration
- [ ] `extensions/assistant`: ships the `agent.turn` flow as a **flow document** (not code):
      trigger `chat.prompt` → `session.info` (provides session) → `context.build` →
      `provider.chat` with `binding: "$input.modelRef"` → terminal node emitting
      `reply.completed` reference; the flow is installed active (first-party)
- [ ] `extensions/chat`: view — message list from facts (projection: chat messages under
      the active trace/thread), composer, model dropdown fed by a **direct capability
      invocation** (`provider.list_models` through `InvokeCapabilityUsecase` — no flow),
      model choice stored as a `model.selected` fact (one source of truth, Monday's B8
      inverted); send → emits `chat.prompt { text, modelRef }` under a fresh traceId;
      streaming render: `bus.attach(streamId)` (via IPC bridge event) appends chunks live;
      stop button → cancel run/stream; error/aborted states render partial text honestly
- [ ] Session capability (`session.info`): minimal v1 — session = current trace context +
      thread facts (the thread projection from epic 04 extended: `thread.selected` facts);
      keeps the flow's first stage real without importing chat concepts into core
- [ ] Streaming over IPC: renderer attaches to streams through the bridge (epic 14's
      subscription channel generalized: `stream.attach(streamId)` IPC event → chunk events →
      terminal); chunk delivery to renderer is throttled/coalesced (animation-frame batching,
      decision recorded) so 4k chunks don't drown the renderer
- [ ] Webhook proof (ties epic 11): a `sensor.note` webhook trigger flow that appends a fact
      visible in chat's thread — small, proves the outside-in path with real HTTP
- [ ] E2E journeys (Playwright): (1) open app → select model from dropdown (populated via
      direct invocation) → send prompt → stream renders live → reply completes as a fact;
      (2) stop mid-stream → partial text rendered, `stream.aborted` fact; (3) trace
      waterfall shows the full turn: prompt → session → context → provider → reply;
      (4) webhook POST → fact appears
- [ ] Model-switch proof: switching model mid-conversation changes the next turn's bound
      capability (dynamic binding observed in two waterfalls with different providers)
- [ ] Docs: `docs/architecture.md` walkthrough marked implemented-true; the context/profile
      pattern documented as the reference for building any provider-like extension

## Acceptance

- The owner's example works verbatim: dropdown lists models from the provider; prompt send
  flows through session → context → the **selected** provider; tokens render live; the
  finished reply is one fact.
- Two different provider profiles (e.g. full vs lean) produce visibly different context
  plans from the same conversation — profile-driven switching as data, zero string
  matching anywhere (test asserts the absence of name-based inference).
- The log for one chat turn stays bounded (stream facts ≤ 4 + turn facts) — the ≤4-rows
  claim holds in the real path, not just unit tests.
- All four e2e journeys pass against a built app; the chat extension imports only the sdk.
