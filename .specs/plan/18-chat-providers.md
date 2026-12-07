# Epic 18 — Chat & providers

> **Dropped on 2026-12-08**: the owner dropped the chat stack — the `chat`, `omlx-provider`,
> `assistant` and `context` extensions — because it did not work as wanted. The core patterns
> live on in `docs/capabilities.md`; the checkboxes below are history.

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

- [x] `extensions/omlx-provider` (first-party extension): capabilities `provider.list_models`
      (queries the oMLX API, returns models + profiles: context window, capabilities,
      preferences — the ContextProfile as **data**), `provider.describe_models` (profiles for
      the context builder), `provider.chat` (input: ContextPlan + modelRef; opens a stream,
      pushes chunks as signals, emits `stream.completed` with the final text; AbortSignal
      respected; errors → `stream.failed`); settings schema (base URL, defaults) rendered by
      epic 14's settings UI — shipped with camelCase ids (`provider.listModels`,
      `provider.describeModel`) per the naming mold (deviation); the settings schema renders
      in the settings UI; the e2e points it at a local stub server, never a third party
- [x] Context capability (first-party, `context.build`): reads the active model's profile
      (via `provider.describe_models`), pulls layers through blackboard getters (log tail via
      query port, session info, optional memory hits), orders layers by stability (cache
      rule: fixed prefix first, variable last), respects the profile budget (window −
      reserved), emits `context.built` with the plan; per-profile toggles (persona on/off,
      notes, RAG) are **settings data** — the per-model switching that Monday could only do
      with string matching, done as configuration — shipped in `extensions/context`; the
      profile is read back from the recorded `model.selected` fact rather than re-asked
      per turn; the absence of name-based inference is asserted in its tests
- [x] `extensions/assistant`: ships the `agent.turn` flow as a **flow document** (not code):
      trigger `chat.prompt` → `session.info` (provides session) → `context.build` →
      `provider.chat` with `binding: "$input.modelRef"` → terminal node emitting
      `reply.completed` reference; the flow is installed active (first-party) — the session
      travels by the blackboard and the reply node is `reply.complete`; install is proven by
      `shell.int.test.ts` and the e2e journeys
- [x] `extensions/chat`: view — message list from facts (projection: chat messages under
      the active trace/thread), composer, model dropdown fed by a **direct capability
      invocation** (`provider.list_models` through `InvokeCapabilityUsecase` — no flow),
      model choice stored as a `model.selected` fact (one source of truth, Monday's B8
      inverted); send → emits `chat.prompt { text, modelRef }` under a fresh traceId;
      streaming render: `bus.attach(streamId)` (via IPC bridge event) appends chunks live;
      stop button → cancel run/stream; error/aborted states render partial text honestly —
      shipped with `threadId` on the prompt and the thread a stable id (deviation)
- [x] Session capability (`session.info`): minimal v1 — session = current trace context +
      thread facts (the thread projection from epic 04 extended: `thread.selected` facts);
      keeps the flow's first stage real without importing chat concepts into core — shipped:
      the thread is read from the trigger fact's `threadId` against `ctx.listFacts`, because
      no `thread.selected` fact exists (deviation)
- [x] Streaming over IPC: renderer attaches to streams through the bridge (epic 14's
      subscription channel generalized: `stream.attach(streamId)` IPC event → chunk events →
      terminal); chunk delivery to renderer is throttled/coalesced (animation-frame batching,
      decision recorded) so 4k chunks don't drown the renderer — shipped: the bridge
      coalesces chunks on a 50 ms window (deviation: not view-side rAF)
- [x] Webhook proof (ties epic 11): a `sensor.note` webhook trigger flow that appends a fact
      visible in chat's thread — small, proves the outside-in path with real HTTP — shipped as
      `extensions/sensors` and proven by `tests/e2e/webhook-journey.spec.ts`
- [x] E2E journeys (Playwright): (1) open app → select model from dropdown (populated via
      direct invocation) → send prompt → stream renders live → reply completes as a fact;
      (2) stop mid-stream → partial text rendered, `stream.aborted` fact; (3) trace
      waterfall shows the full turn: prompt → session → context → provider → reply;
      (4) webhook POST → fact appears — `chat-journey.spec.ts` (1 + 3 + the bounded-log
      claim), `chat-stop.spec.ts` (2), `webhook-journey.spec.ts` (4), all against a built app
- [x] Model-switch proof: switching model mid-conversation changes the next turn's bound
      capability (dynamic binding observed in two waterfalls with different providers) —
      `model-switch.spec.ts`; the shipped oMLX maps every model onto one capability, so the
      journey swaps in a fixture provider whose two models answer through two (deviation)
- [x] Docs: `docs/architecture.md` walkthrough marked implemented-true; the context/profile
      pattern documented as the reference for building any provider-like extension — the
      walkthrough now matches the shipped turn; `docs/capabilities.md` carries
      "The provider pattern"; the glossary pins ContextProfile, ContextPlan, Thread and Turn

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

## Deviations

- Capability ids are camelCase: the plan's `provider.list_models` / `provider.describe_models`
  shipped as `provider.listModels` / `provider.describeModel`, the naming mold's verb-first
  camel form; docs and flow documents carry the shipped ids.
- Capabilities declare no permissions: the gate and its operation classes exist, and the
  shipped extensions declare nothing — nothing in the chat stack needs a human at invoke.
- The profile's `modelRef` is the Anvil capability id that answers, resolved by the binding
  node as-is; `preferences` is an empty slot with no consumer in v1.
- Per-model toggles (persona, notes, memory) are settings data on `anvil.context`, keyed by
  exact model id — not fields on the profile.
- No `thread.selected` fact exists: `session.info` reads the thread from the trigger fact's
  `threadId` against `ctx.listFacts`; the plan's thread-projection extension was not built.
- The chat thread is a stable id (`chat`): a per-mount uuid would lose the conversation on
  restart and keep outside senders out of it — the webhook note lands in the same thread.
- IPC `facts.list` carries no `order` field: `order: 'desc'` lives on the port and
  `ctx.listFacts` only; the view reads with limits and folds instead.
- Chunk throttling is the bridge's 50 ms coalescing window, not view-side animation-frame
  batching; the renderer is not drowned either way. Decision recorded here.
- No auto-scroll in chat v1: the message log scrolls by hand.
- Waterfall rows carry fact type, source and offset, not payloads: the model-switch journey
  reads the bound capability from the `node.started` row's details inside each turn's
  waterfall session.
- The e2e points oMLX at a local stub server by seeding the settings store: the shipped
  default collides with a live oMLX on the test machine, and no journey touches a network.
- The model-switch proof runs against a fixture provider: the shipped oMLX maps every model
  onto one capability, so no second bound capability exists to observe with it.
- Mid-epic core change: a run inherits its trigger fact's trace, so journey 3's waterfall
  holds the prompt beside the nodes it drove; runs without a trigger still mint a fresh one.
- The chat view imports `@anvil/ui`: the acceptance line says "imports only the sdk", but
  AGENTS.md lets renderer-bundled view code reach the design system; the module and the
  view's logic import `@anvil/sdk` alone.
