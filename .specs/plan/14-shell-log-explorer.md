# Epic 14 — Shell & log explorer

**Phase**: D — surfaces
**Depends on**: 04, 10, 13
**Delivers**: the human surface, working in full: the fixed shell layout (left menu of
registered views, settings button at bottom, view content region, view-defined footer), the
view contribution mechanism over IPC, extension settings/configuration UI, and the first
real view — the log explorer (fact browser + trace waterfall). From this epic the app is
usable by a human without a terminal. Doc: `docs/ui-shell.md`.

## Tasks

- [x] `IpcEndpoint` (infrastructure/driving): preload bridge exposing usecase ports to the
      renderer — typed channel contracts (zod on both sides, generated from the same schemas
      as MCP tools later); renderer imports **no** core internals (boundaries lint)
- [x] Shell layout (renderer): left menu (view entries with order from registration),
      settings button pinned bottom, main content region, footer region (view-supplied or
      collapsed); calm styling per design system; window persists in tray later (epic 19) —
      v1: window close keeps main process alive (process-lifetime services already are)
- [x] View registry: extensions register views (`views` contribution, epic 10 parses them);
      shell renders the selected view's React component in the content region; view API
      (sdk): `{ id, title, order, component, footer?, menuIcon? }`; invalid/failed view
      renders an ErrorState, never crashes the shell
- [x] View↔core data access: views call usecases through the IPC bridge only; a
      `useFacts(query)`-style hook (sdk/renderer shared) wraps query + pagination +
      subscription (new facts refresh paged views live — bus-driven invalidation over IPC
      events)
- [x] **Log explorer view** (first-party, `extensions/log-explorer`): fact browser — type
      filter (incl. `prefix.*`), source filter, from/to pickers, trace filter, keyset paging
      (load-more on seq cursor), row detail drawer (full payload + trace fields); trace
      waterfall — facts of one traceId as a timeline/waterfall (node facts nested under run
      facts, stream facts inline, rejection facts highlighted); empty/loading/error states
- [x] Settings UI: per-extension settings form rendered by `SchemaForm` (epic 13) from the
      manifest schema; save validates + persists (epic 10 usecases). Deferred, recorded as
      an epic deviation: the app-level settings section (listener port, defaults) — the
      webhook port stays env-driven
- [x] Extensions view: list (id, version, status: pending/active/invalid/revoked), approve /
      re-approve / revoke actions (epic 10 usecases + facts), per-extension settings entry,
      shipped flows list with status (active/proposed)
- [x] IPC contract tests: every exposed channel round-trips with real schemas; renderer
      bundle contains no core imports (build-time check)
- [ ] E2E journeys (Playwright): shell renders menu from registered views; log explorer
      browses a seeded fact log and pages; waterfall renders a seeded run trace; extension
      approve flow (drop pending extension → approve in UI → active)
- [ ] Docs: `docs/ui-shell.md` — shell contract marked implemented; view API documented as
      the extension-author contract

## Acceptance

- Launching the app shows the shell with menu entries from installed extensions; selecting
  log explorer shows real facts from a live log.
- A seeded flow run renders as a readable waterfall; a rejected write is visible as a
  rejection fact, highlighted.
- An extension in `pending` can be approved through the UI and becomes active without
  restart.
- E2e journeys pass against a built app; renderer violates no boundary.
