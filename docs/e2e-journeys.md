# E2E journeys

The e2e suite proves features: each spec shows one gate works. The journeys of epic 27 are
task-shaped — one spec drives the live app through what a person does, end to end, and
asserts what the person sees. This file is the coverage map: the main journeys, what the
existing specs already carry, and the gaps the epic fills. The guide — how to write a journey
spec against the harness — is at the end of this file.

The journeys run against the built app through the existing harness. The model is the local
stub, `omlxStubServer`: a test never reaches the network. Playwright locators carry
`exact: true`.

## The journeys

**1. First run.** A fresh profile comes up: the shipped extension is approved, the provider
is configured, and the first chat message answers.
Carried by: `first-run-journey` (a fresh profile approves a dropped extension, configures
the provider through its settings form, and the first message answers), `approve-extension`
(a dropped-in extension is approved through the UI and becomes active), `chat-ui` (the chat
draws what its show capabilities feed it), `preferences` (start minimized, theme).
Covered — the journey spec walks them to a first reply.

**2. A chat turn.** A prompt goes in, the reply streams, tool calls run and are decided, the
answer lands, and the turn links to its waterfall.
Carried by: `chat-journey` (streams, stops, retries, queues, forks, compacts, restarts; the
picker; the reasoning fold; the waterfall link), `mcp-tool-loop` (a free call runs inside
the turn and feeds its result back; a gated call waits on the approval),
`approval-turn-journey` (a chat-UI turn whose gated call is decided from the Approvals
dropdown, and answered), `manifest-tool-journey` (a manifest tool lists in the plan and
executes inside the turn, free of approvals) and `websearch-journey` (a gated search waits
on Approvals and runs its frozen query against the stub stack).
Covered — the approval turn walks the built chat, the Approvals surface and the dropdown in
one spec, and the manifest tools walk both classes: the free one runs unasked, the gated
one waits on a decision.

**3. Manage sessions.** Sessions are created, switched, renamed, pinned, archived, and an
old conversation is found by search.
Carried by: `chat-journey` (a session is renamed and archived from its row) and
`search-journey` (an old conversation is found by search in the chat, and `log.search`
finds the same words through MCP).
Partial — pinning is unproven; the search walks end to end.

**4. Compaction.** A long session compacts itself when the plan no longer fits the window.
Carried by: `chat-journey` (compaction and restart; the picker compacts to its window).
Covered.

**5. Build and run a flow.** A flow is designed, saved, run and its trace followed; an
agent's proposal is decided in Approvals and its activation followed in the log. A human
save goes active straight through the gate, so the proposal is always an agent's.
Carried by: `authoring-journey` (design, run and trace in one walk, then the agent's
proposal decided and its activation followed), `designer-journey` (the canvas mechanics in
detail), `approvals` (the decision path in detail), `designer-perf` (the canvas at 200
nodes).
Covered — the journey walks design → decide → trace as one spec.

**6. Manage extensions.** Extensions are switched on and off and their settings sections
render.
Carried by: `extensions-toggle`, `settings-contributions`.
Covered.

**7. Configure the app.** The theme is chosen and survives a restart; the listener port
moves and holds; start-minimized and quit behaviour hold.
Carried by: `preferences` (four tests), `listener`.
Covered.

**8. Follow the work.** The log explorer pages a live log, and a run's waterfall renders.
Carried by: `log-explorer`, `log-explorer-seeded`, `inspector-sheet` (seven tests on the
sheet's states).
Covered — the search that belongs to journey 3 walks in `search-journey`.

**9. A webhook lands.** A POST posts a note into the thread and the log shows the fact.
Carried by: `webhook-journey`.
Covered.

**10. An MCP client drives Anvil.** A registered server is discovered, and sessions and
prompts travel over MCP through the same capabilities.
Carried by: `mcp-parity`, `mcp-tool-loop`.
Covered.

**11. Recovery.** The crashed route shows its error state, and a turn cut off by quitting
ends as interrupted after a restart.
Carried by: `crash-route`, `chat-journey`.
Covered — and resilience stays out of this epic's scope, per the person who scoped it; these
specs keep passing and no new ones join.

**12. The shell around all of it.** Surfaces order and persist, the strip survives overflow,
the frame walks, and windows open where they should.
Carried by: `frame-walk`, `strip-overflow`, `surface-order`, `window-opens`.
Covered.

## Interaction quality

Cross-cutting, not one journey: keyboard-only paths over the main surfaces, visible focus
and focus order, ARIA states, and reduced motion.
Carried by: `interaction-quality` (the surfaces walk by keyboard and ⌘ shortcuts, focus
stays visible and ordered, the ARIA states say what the pointer sees, reduced motion drops
the transitions), `inspector-sheet` (reduced motion skips the drawer's slide).
Covered.

## The gaps this epic fills

- Journey 1, first run — the task "Journey specs, first run".
- Journey 5, design → decide → trace — the task "Journey specs, authoring".
- Interaction quality — its own task.
- The guide, glossary and changelog — the task "Docs and glossary".

The two further gaps have been filled: the search journey (3) walks in `search-journey`,
and the chat-UI-driven tool approval turn (2) walks in `approval-turn-journey`.

## Writing a journey spec

One spec walks one journey through the built app the way a person does, and asserts what
the person sees — never the internals the walk passed through. A feature spec proves one
gate; a journey proves the handoffs between gates. The tier rules live in
`.specs/workflow.md`; a journey is user-visible by definition.

The harness, in `tests/e2e/`:

- `appHarness` — `makeHome()` makes a fresh profile directory, `launchAnvil(home, port)`
  starts the built app against it (the database inside the home, the repo's `extensions/`
  as first-party, `home/extensions-external` for dropped-in ones), `disposeHome(home)`
  removes it. An extension the journey installs goes into `extensions-external` before the
  launch, manifest and module included.
- `omlxStubServer` — `startOmlxStub()` stands up a local model that answers word by word,
  records every completion and web search it receives, and serves `/v1/web/search` from a
  scripted result list; point the provider's settings — and, for the web-search journey,
  the websearch extension's own `baseUrl` setting — at its `baseUrl` through the real
  settings store. A test never reaches the network or a third party.
- `surface`, `settings`, `inspector` — `openSurface`, `openSettingsSection` and
  `openInspectorView` drive the frame the way a person does.
- `seedProposedFlow` — writes a proposed flow revision behind the app's back with
  `node:sqlite`, for the agent half of a journey the UI cannot play.

Rules the suite holds:

- Playwright locators carry `exact: true`: a short name that is a substring of another
  selects the wrong element and hangs the walk.
- The e2e gate builds the app fresh before running. Running `pnpm exec playwright test
  <spec>` directly uses the existing build: rebuild with `pnpm exec electron-vite build`
  after any change to the app's source; a spec runs fresh from its own file.
- A journey sets its own `test.setTimeout`: startup, an approval and a walk do not fit the
  30-second default.
- Prove the test catches its bug: mutate the product the walk depends on, watch the spec
  fail at the intended line and nowhere else, restore byte-identical, rebuild.
