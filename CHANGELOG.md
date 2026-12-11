# Changelog

What changed and exactly when. Monthly sections, day-dated entries: one to three lines,
epic and task reference, commit sha. Entries older than three months, or a month section
that outgrows its block, are compacted by `skills/compact-changelog`; git keeps the
detail, this file keeps the digest.

## 2026-12

### 2026-12-11

- The second audit found the source check in the two self-defences untested: removing it
  kept every test green. Forged-source fixtures now carry it — a decision-shaped fact a
  capability emitted proves nothing, and deleting the check fails exactly the new tests.
  Also: the capability schemas mirror the manifests, a 200 with no readable body reads as
  a named failure, and the audit's follow-ups live in the plan with their shape
  (epic 29 — audit).
- The settings spec carries the web search section: its exact list gains the contributed
  section, and the walk renders the stack setting the generic form draws (epic 29).
- The docs name the new nouns: a tools doc covers the sources, the classes, the
  self-defence and the catch-up; the glossary pins the manifest tool, broadens the trust
  class to the directory, and puts the time line on the ContextPlan; the coverage map
  carries the two manifest journeys (epic 29).
- The directory's catch-up reads the log through the last `app.started`, the shell's
  per-process marker: a loaded fact from a dead process no longer puts an extension this
  process never loaded back into the tools, and a withdrawal made at runtime survives the
  next loaded fact. Its test now answers through the store's query contract, so dropping
  the newest-first read fails it (epic 29 — audit).
- The persona falls back to UTC when a host resolves no zone, the clock manifest's zone
  must name at least one character, and a non-zero offset is pinned in the persona and
  clock tests (epic 29 — audit).
- Two journeys walk the directory end to end, against loopback stubs and never the network:
  the clock lists in the plan and executes inside the turn free of approvals, and the gated
  web search waits on Approvals, runs its frozen query against the stub stack once decided.
  The stub now records every completion and search the app sends, so a journey asserts on
  what the provider offered and what the stack received (epic 29).
- The websearch extension joins the directory, both tools gated by their approved manifests:
  `websearch.search` and `websearch.fetchPage` reach the oMLX stack — which owns the search
  provider and turns pages into markdown — and each capability refuses any call the log holds
  no decision for, because a query or a url is a channel out (epic 29).
- The terminal extension joins the directory, gated by its approved manifest: every
  `terminal.runCommand` call waits for the owner's approval — which carries the command —
  and the capability itself refuses any call the log holds no decision for, the way
  mcp.callTool refuses a gated server, because the directory is not the only door in
  (epic 29).
- The clock extension joins the directory as the first manifest tool: `clock.currentTime`
  answers on demand, in the machine's zone or one the caller names, free by class. The
  directory also catches up from the log on every loaded fact, so an extension approved
  before `anvil.context` on a first boot no longer loses its declared tools (epic 29).
- The current time rides into every ContextPlan as one line on the persona, in the machine's
  zone: a turn answers "what time is it" without a tool round trip, and the clock tool stays
  for on-demand and other zones (epic 29).
- Tools left the core: the context extension holds the tool directory — one owner per name,
  declarations enter only from the core-emitted loaded fact, a gated execute proposes and the
  decision fact proves the frozen resume — and the chat engine extension runs the turn. MCP
  became a plain source that syncs its servers' tools into the directory and refuses a call
  that did not come through it; the core lost the registry, the three `ctx` tool methods and
  the withdraw-on-unload purge, keeping one generic invoke door (epic 28, ADR-0024).
- Revalidating a diverged extension now emits `extension.disabled` after the unload, so the
  directory withdraws the tools of an extension that was unloaded under it instead of
  serving them (epic 28).
- The directory's guarantees survived an audit of the build: a resume is proven only by a
  fact the gate emitted, one owner holds each tool name, the sync runs one at a time and
  sweeps the connections of servers the settings switched off (epic 28 — audit).
- A gated MCP server is guarded by its own saved entry: `mcp.callTool` refuses a call to a
  gated server unless the log holds a decision for that exact tool and arguments, so a
  directory entry registered free against it cannot waive the gate (epic 28 — audit).
- A failed MCP sync no longer leaves orphaned tools: a refusal mid-sync withdraws the names
  it had already registered, and a name stays tracked until its withdraw takes, so the
  directory and the client's own list always agree (epic 28 — audit).
- The e2e journeys survive the directory: the log explorer's first page holds the oldest
  hundred, so the fact assertions filter the log by type, and the designer's flow list
  ellipsizes a long flow id instead of overflowing the panel — the frame walk caught it
  (epic 28 — e2e).
- The keyboard walk no longer races the strip: it read the surface tabs the moment the
  strip showed, and under parallel load the extension surfaces had not registered yet — the
  walk now waits for them, the way the focus walk waits for the model picker.

### 2026-12-10

- ADR-0024 and the epic 28/29 plans: tools leave the core. The context extension holds the
  tool directory (register, list, execute), a chat engine runs the turn, MCP becomes a plain
  source, and the core loses the registry and gains one generic invoke door; epic 29 carries
  the clock, terminal and web-search sources and the time injection (epic 28/29 plans).
- The e2e focus walk raced the models feed: the walk counts the composer's model picker
  among its six stops, but under parallel load the picker could render after the first Tab,
  the walk wrapped early, and the gate failed on ordering rather than focus — three flakes
  in five full-suite runs blocked the release checklist. The walk now waits for the picker.
- The release smoke gate could no longer see the app: epic 25 turned the surface strip into
  a tab list and the engine views moved into the inspector, so it waited on buttons that no
  longer existed and blocked the v0.2.0 release. It now waits for the Chat tab and reads the
  Log explorer through the inspector, the way the e2e harness does.
- v0.2.0 released: session search on the log's BM25 index, the core tool registry, standing
  approval grants, the selection edge and fill, the journey suite and the AI-team bootstrap,
  packaged as `release/Anvil-0.2.0-arm64.dmg`, smoke-gated and tagged (release checklist).
- Session search runs on the log's full-text search: `sessions.search` queries the BM25
  index over the title and conversation facts in one search, scores a title match above a
  content match, and never returns an archived session; the chat's search box debounces
  into it and draws each match with the snippet that earned it (epic — search from the
  chat).
- Chat replies render as markdown: `MarkdownText`, a design-system component, draws the
  model's formatting — lists, headings, quotes, fenced code, emphasis and http(s)/mailto
  links — as elements, never raw HTML, tolerating half-streamed markers; its links open in the
  browser, where a navigation guard keeps the app's own page from ever being replaced
  (epic 26 — MCP client).
- The chat shows the reasoning: a folded row per exchange — a pulsing "Thinking…" while the
  turn works, "Thought" once it finished — that opens to the thought, and the thought stays
  with the reply's history (epic 26 — MCP client).
- The model's reasoning streams beside the reply: `provider.startReply` opens a
  `provider.thinking` stream and pushes the `reasoning_content` deltas into it, closing it on
  every exit path; `provider.awaitReply` answers the thought, and
  `sessions.recordReplyOutcome` records it with the completed reply, so a history fold carries
  the reasoning that led to each answer (epic 26 — MCP client).
- A turn on a session with no model picked yet no longer dies at the compaction plan: the
  plan names the model that writes the summary — the session's when the flow gives one, the
  extension's own default when not — so `provider.summarise` always receives one, where the
  history's bare model used to reach it undefined and the gate rejected the whole turn.
- The log gained a full-text search: `EventLogPort.search` matches words against each
  fact's type and payload strings through an FTS5 index that repairs itself from the
  facts table, answers BM25-ranked with snippets, and the `log.search` MCP tool exposes
  it — the conversation lives in `session.prompt.submitted` and `session.reply.completed`.
- The e2e suite walks the person's journeys as one spec each — a first run to a first
  reply, design to decision to trace — and measures keyboard walks, focus, ARIA states
  and reduced motion against the built app; the coverage map and the writing guide live
  in `docs/e2e-journeys.md` (epic 27 — e2e journeys).
- Selected list items and settings menu items carry the tab bullet's edge and fill: a
  strong border over the selected background in every theme, so selection reads as a raised
  thumb in any list of regular components — the flows list, the session menu, the settings
  nav — instead of a colour wash alone.
- A gated operation's Approve button is a split control: the button still approves once,
  and the chevron beside it offers "Approve in this session" and "Always approve". A
  session grant lives in the gate's memory; an always grant appends the operation to the
  app preferences, so the gate stops proposing it. A `humanAlways` operation is never
  granted, and approvals now carry their operation class on the wire, so the views promise
  grants only where the gate honours them (deferred epic — approval dropdown, ADR-0021).
- The core gained a tool registry: extensions contribute tools at runtime through the call
  context — `ctx.registerTool`, `ctx.unregisterTool`, `ctx.getTool` — and a tool call
  resolves its name there instead of trusting a routing table the caller could shape. The
  MCP client aggregates every server's listing into the registry and withdraws a server's
  tools when it is disabled, fails or leaves the settings; unloading an extension withdraws
  the tools it contributed (deferred epic — tools through the MCP client, ADR-0022).

### 2026-12-09

- The thread folds the tool path to one row between the turns — "Working · calc--add" while
  a call waits, "Used N calls · …" once they land — so a tool-heavy exchange reads as its
  prompts and replies; opening the row shows the original hops, the call states and the
  result text (epic 26 — MCP client).
- The compaction summary is the model's: `context.planCompaction` decides the fold and
  writes the prompt, `provider.summarise` has the model write the summary, and
  `context.commitCompaction` records it — the one path for the overflow trigger and the
  on-demand "Compact now". The mechanical summary stays as the floor, so a failed or
  missing summary never fails the turn.
- The session fold pages through the log on the seq cursor: the completion check and the
  history read every fact instead of one capped slice, so a session past 100 facts no
  longer drops the result it just appended and stalls the turn (ADR-0020, epic 26 — MCP
  client).
- The MCP client doc carries the tool loop — the provider's terminal outcome, the routing
  and resume flows, the session's hops, the inline path, and the restart rough edge — and
  the glossary pins the nouns: server entry, trust class, routing table, tool hop, tool
  loop (ADR-0020, epic 26 — MCP client).
- The tool loop runs end to end in the live app: the e2e covers discovery against a
  loopback MCP stub, a free call routing inside a turn and feeding its result back, and a
  gated call waiting on the Approvals queue and running on the decision — the model stub
  answers the tool round the way the vendor streams it, fragments and all (ADR-0020, epic
  26 — MCP client).
- The thread shows the tool path: each hop renders the words the model spoke with it and
  the calls beneath, waiting, the result text, or the refusal reason — the path inline in
  the exchange while the Approvals section stays the global queue (ADR-0020, epic 26 —
  MCP client).
- The chat routes tool calls and re-sends the answered turn: `chat.prompt` carries the
  calls and the routing table to the recorder, `chat.toolRound` routes the calls a reply
  ended with and appends their results, `chat.continueTurn` re-sends the conversation once
  every call has one, and three flows over the decision facts run an approved call or
  record a refusal (ADR-0020, epic 26 — MCP client).
- A decided tool call resumes: `mcp.handleToolCalls` reads the calls the trigger names and
  freezes the session coordinates with each gated call, and `mcp.resumeToolCall` answers a
  decision fact — an approved call runs through its frozen snapshot, a rejection or an
  expiry refuses it — so the loop needs no re-read of the gate (ADR-0020, epic 26 — MCP
  client).
- The plan carries the tool-call thread: `context.build` renders hops as the assistant
  message with its calls and the tool results beneath, a refusal reading as the model
  reads it, an unanswered hop skipped because the API refuses a call without its result;
  the omlx provider shapes the hops into the OpenAI wire — `tool_calls` with JSON-string
  arguments, `tool_call_id` on the result (ADR-0020, epic 26 — MCP client).
- Sessions keep the tool-call thread: an exchange holds hops — the words spoken, the calls,
  the results under them — `sessions.recordReplyOutcome` records a reply that ended with
  tool calls as `session.toolCalls` without closing the exchange, `sessions.appendToolResults`
  stores results and completes the round only when every call has one, and
  `sessions.getHistory` names the exchange a turn is still working on (ADR-0020, epic 26 —
  MCP client).
- Approval decision facts carry the frozen payload: `approval.approved` and
  `approval.rejected` record what the proposal froze, so the resume flow over the decision
  facts (ADR-0020) executes or refuses the call without re-reading the gate, and the log
  audits what was decided (epic 26 — MCP client).
- `mcp.handleToolCalls` routes the calls a reply ended with: the saved server decides the
  trust class, a free server's tool runs at once and records the call, a gated server's
  becomes a pending approval with its payload frozen, and a gate refusal runs the call
  (ADR-0020, epic 26 — MCP client).
- The omlx provider reads the model's tool calls: a reply that ends with `tool_calls` closes
  its stream as spoken and answers `provider.awaitReply` with state `toolCalls` and the
  calls, fragments reassembled and arguments parsed (ADR-0020, epic 26 — MCP client).
- Capabilities can propose: the capability context carries `requestApproval`, wired to the
  approval gate, so an extension's gated operation becomes a pending request with its payload
  frozen and executes nothing until a human decides (ADR-0020, epic 26 — MCP client).
- The chat injects the MCP servers' tools: `mcp.toolDefinitions` answers the OpenAI-shaped
  definitions of the enabled servers with a routing table back to server, tool and trust
  class, the `chat.prompt` flow carries them to `provider.startReply`, and the completion
  request takes a `tools` array only when a server is registered (epic 26 — MCP client).
- The `mcp-client` extension grows its client backend: `mcp.listTools` and `mcp.callTool`
  speak the initialize/tools subset over stdio and streamable HTTP, connections are cached
  per server and rebuilt when the entry changes, every connection state change and every
  tool call records a fact, and the panel's "Check connections" shows how each server
  ended (epic 26 — MCP client).
- The `mcp-client` extension arrives with its management panel: a "MCP servers" settings
  section lists, adds, edits, removes and enables external server entries over stdio or
  streamable HTTP, each with a trust class defaulting to gated (epic 26 — MCP client).
- ADR-0019, proposed: the MCP client is a `mcp-client` extension that hand-writes the
  initialize and tools subset over stdio and streamable HTTP; each server entry carries a
  trust class, and a gated server's tool calls become pending approvals (epic 26 — MCP
  client).
- Auto-compaction names the exchange it keeps and the history places the marker before it,
  so the turn a compaction kept survives into later plans instead of dropping out of them
  (chat follow-ups).
- Retry queues while a later turn still works instead of racing it, a prompt queued into an
  idle session runs at once, the model picker no longer reads another session's context,
  and the sessions leave off a model window the history could not carry instead of killing
  the turn (chat follow-ups).
- A prompt sent while the session works queues: the queue shows above the composer, every
  row removable before it runs, and `chat.drain` pops the queue as each turn ends, so the
  queued turns run in order on the model they waited on (chat follow-ups).
- Retry replays a failed turn: the `chat.retry` flow records the failed exchange's prompt
  again, so `chat.prompt` runs the turn anew on the session's model, and the failed turn
  stays in the log (chat follow-ups).
- Every finished turn links to its waterfall: the stopped and the failed reply carry the
  link too, and the trace drawer floats over the conversation instead of being pushed into
  the layout below the surface (chat follow-ups).
- The composer's model picker chooses the model a session runs on: `omlx.provider` lists the
  chat models oMLX serves with their context sizes, and the pick rides with the prompt or is
  recorded for an open session, so plans and compaction are measured against the picked
  model's window (chat follow-ups).
- A turn whose plan would overflow the model window compacts itself: `context.build` sums up
  the turns before the one in flight, keeps the question being answered, and records the
  compaction as a stream entry (chat follow-ups).
- The session list's rows rename and archive: the pencil edits the title in the row, the
  archive box takes the session out of the list, and archiving the open session moves the
  view to a new one. Both run through `chat.rename` and `chat.archive` (chat follow-ups).
- The stub provider is gone: `omlx.provider` now answers the `provider.*` capabilities,
  streaming oMLX's OpenAI-shaped reply live into the chat stream, with the server's base URL
  read from its setting. The e2e journeys point that URL at a loopback fixture, so no test
  reaches a model (chat follow-ups).
- Each session keeps its own composer draft: switching sessions swaps the unsent text, and
  sending clears the draft it was typed in (chat follow-ups).
- A turn cut off by quitting now ends as interrupted after a restart: the shell records an
  `app.started` fact at startup, and `chat.recoverTurns` records failed replies for the
  exchanges the dead run left open, so no session stays "working" for ever (chat follow-ups).
- The epic 24 audit's fixes: the reply streams live and Stop ends the running turn, through
  `provider.startReply` and `provider.awaitReply`; each reply folds onto its own exchange; the
  session list re-feeds on every session fact and the meter after every turn; compaction
  replaces the exchanges it summarised; forks are listed and cut at their fork point; pinning
  keeps a session's place, and a prompt without text titles its session Untitled (epic 24,
  audit).
- The epic 25 audit's fixes: a dialog's backdrop no longer closes the inspector under it; the
  chat's composer keeps a usable width at the smallest window; collapsing or opening a panel
  hands focus to the button that replaces the pressed one, and its toggle reports expanded
  instead of pressed; a session row's name carries its status; a tab hidden while the strip is
  reordered keeps its slot (epic 25, audit).
- An e2e run no longer takes the screen: each window opens off every display without the
  focus, still painting (epic 25, e2e windows).
- The start card's dot takes no pointer, so a drag from it no longer ends in "not on the
  canvas"; its links stay derived (epic 25, start dot).
- A card dragged by hand keeps its spot through Save, and a save no longer reopens the
  previous revision for a moment while the list catches up (epic 25, drag positions).
- Epic 24 merges to `main` (f5741e7..3d111a4): the chat as four extensions, `chat-ui`,
  `sessions`, `context` and a stub provider, wired by `chat.*` flows (epic 24).
- Epic 25's first part merges to `main` (3d111a4..f6b891e): one design system in `@anvil/ui`
  for the canvas surfaces, floating tabs and a lifted inspector sheet, the sensors extension
  removed, auto-arrange and reorderable surface tabs (epic 25).
- The sensors extension is gone. The webhook e2e and the release smoke load a test-only
  intake fixture as first-party, and the architecture's worked example is one chat turn
  (epic 25, sensors).
- Scrollbars are thin and trackless everywhere; the thumb shows on hover or focus, and always
  in high contrast, so a classic macOS scrollbar no longer covers a list (epic 25, scrollbars).
- The designer has no strip above the canvas: Run now and Save sit at the bottom right
  under the panel, the notices float over the top edge, and an empty, loading or error
  canvas shows its message in the middle (epic 25, designer header).
- The canvas controls arrange a flow left to right or top to bottom, dropping hand-placed
  cards and fitting the view (epic 25, auto-arrange).
- Surface tabs reorder by drag or `⌥⇧` and the arrows; the order is kept across restarts
  (epic 25, surface tabs).
- `@anvil/ui` draws a canvas surface's panels: `FloatingPanel` serves either edge, resizes,
  and can collapse to its button in the same corner, folding into it unless reduced motion
  is asked for; the designer and the chat use it, so a collapsed panel leaves a button where
  it was (epic 25, floating panel).
- One list row, `ListItem`, with `ListGroup` for headed groups, draws the flow list and the
  session list; row actions show on hover, focus or selection (epic 25, list).
- The surface tabs float over the content, the inspector sheet stands past the content with
  the footer below its bottom edge, a press outside it folds it, and it no longer blurs the
  title bar; every scroll body draws through `ScrollArea` (epic 25, shell tabs and sheet).
- Collapsing the chat's context panel no longer resizes the composer, and the empty stream's
  line stands in its middle (epic 25, chat context).
- The chat is a workspace tab: `extensions/chat-ui` owns its port, four `chat-ui.show*`
  capabilities a flow calls and eight `chat-ui.*` facts it records, and names no other
  extension. The canvas page draws the same components (epic 24, chat-ui).
- A capability can feed its own extension's open views: `ctx.feedViews` broadcasts a signal
  the gate stamps with the extension id, the shell forwards it as `views.fed`, and a view
  reads it with `useViewFeed`. Nothing is logged (epic 24, ADR-0017).
- The chat canvas page is redrawn in the flow designer's layout: the conversation fills the
  surface, and sessions and the context plan float over it. The work between a prompt and its
  reply folds to one row, and the prompt box is one line. Sessions list in quiet rows, pinned
  first and the rest under their day; `@anvil/ui` gains a pin icon (epic 24, canvas).
- ADR-0018: sessions are facts, not a store. The log carries every fact; the list and the
  history fold them, and a restart replays them (epic 24, ADR).
- The sessions extension with nine capabilities — start, list, getHistory, rename, archive,
  fork, pin, unpin and recordReplyOutcome. The folds live in the capabilities: an extension
  cannot register a core projection (epic 24, sessions).
- The context extension builds and describes the plan on a shared four-characters-to-a-token
  estimate, and compacts: `context.compact` replaces the turns before a summary (epic 24,
  context).
- The provider extension streams a stub reply in words and stops mid-stream, keeping the
  partial text. omlx replaces it when its own e2e passes (epic 24, provider).
- Eight `chat.*` flows wire the port to the extensions: sessions, open, prompt, stop,
  context, compact, pin and unpin. The prompt flow re-feeds the session list and the
  completed exchange around the turn (epic 24, flows).
- The MCP `events.emit` tool records and dispatches, so a prompt sent over MCP drives the
  same flows the view drives — proven by a parity e2e that lists sessions and sends a prompt
  over MCP (epic 24, MCP).
- The e2e journey starts a session, streams a reply, stops one, forks, compacts and finds it
  all again after a restart; the designer journey scrolls a palette entry into view before
  dragging it (epic 24, tests).
- Documentation: `docs/chat-extensions.md`, the glossary's product nouns (Session, Turn,
  ContextPlan), and `docs/ui-shell.md` and `docs/capabilities.md` synced to what ships
  (epic 24, docs).

### 2026-12-08

- The AI-team bootstrap installs (ai-team): four role files under `.specs/team/roles/`, the
  `ai-team` world skill, the seam-doc convention at `.specs/seams/`, and the
  `check-ai-team` validator that fails while any of them is missing.
- The design canvas draws the chat surface as a second page: sessions in the sidebar, the
  stream with folded thinking, calls and compaction, the composer with the model, the meter
  and the queue, and the context panel with its layers (epic 24, canvas).
- Epic 23 merges to `main` (46aff41..c1d29b6): the flow designer is the design canvas, with the
  canvas as background, floating list and panel, pointer-drawn links and toolbox, and the
  drawer for proposals and traces (epic 23).
- The flow designer's New flow keeps its draft after a row was clicked, instead of reopening
  that row; a rename saved from the list while the canvas holds unsaved edits survives the
  canvas' own save (epic 23, merge audit).
- `docs/ui-shell.md` describes the flow designer as built: frame, strip, flows list, panel,
  cards and links, toolbox, inspector and drawer. The design canvas settles two open
  decisions: flows open folded, and a step with no named output is the end card (epic 23, docs).
- The flow designer's flows list, its toolbox-and-inspector panel and its drawer float 12px in
  from the canvas' edges in framed panels, so the canvas shows around them as it pans. The
  design canvas draws the designer as the app does, and a Surfaces section draws the details
  modal, the trace and the proposal review open over it (epic 23, canvas).
- The flow designer's list, left menu, details modal, floating panel, selection store and
  canvas drop zone carry unit tests, and the e2e journey walks the last untested route: the
  start card opens the trigger editor (epic 23, tests).
- The flow designer's proposed-revision review and the run's trace open as the shell's drawer
  floating over the canvas' right edge — no backdrop, the canvas stays the background; the
  strip's buttons open them and Escape closes (epic 23, proposals and runs).
- The flow designer's trigger is edited from the canvas alone: the start card opens the
  trigger editor in the inspector, and the strip's Edit trigger button and its dialog are
  gone (epic 23, inspector).
- The flow designer's inspector takes the design's three states: a selected step shows its
  parameter form, binding and provides/consumes in the panel's quiet fields, the start opens
  the trigger editor, and nothing selected shows the empty state (epic 23, inspector).
- The flow designer's toolbox drags node cards by pointer: a palette item lifts, a ghost
  follows the pointer, and a drop on the canvas creates the node with default params where
  the ghost lands; native drag and drop is not used (epic 23, toolbox).
- The flow designer's canvas is the full background: the flows list floats over its left edge
  as a framed panel, the trigger bar and run status sit in a strip above the canvas, and the
  fit keeps the graph clear of the list (epic 23, framing).
- The flow designer's canvas re-arranges on every change: a committed link or a new node
  moves the graph back into its derived layout while a hand-moved node keeps its spot, and a
  drop carrying several links keeps them all (epic 23, flow designer).
- The flow designer's canvas draws links by pointer: an empty dot draws one, a linked dot
  moves or removes its links, every landing runs the typed-edge check and shows a refused
  one's reason, and a selected link goes with Delete or Backspace (epic 23, links by pointer).
- The flow designer's canvas draws the design's node cards: the trigger's card at the head
  of the chain, step and end cards, and a side with more than one field folded into one dot
  until the chevron opens it. The start links to every step with no inbound edge as derived
  links: drawn, never stored, and no pointer removes them (epic 23, node card).
- The flow designer's list moves to the shell's left menu and the canvas becomes the
  background: a row click opens the flow on it, and each row's pencil edits the flow's name
  and description in a modal. One floating panel on the right carries the toolbox and the
  inspector, one tab each, resizing by its inner edge; the menu's Refresh also re-reads the
  canvas' own copy of the list, so a flow written behind the app's back opens from it
  (epic 23, layout pivot).
- A view's column widths and open panels persist across restarts: `@anvil/ui` gains
  `useViewLayout`, reading and writing `anvil.layout.<viewId>` in the renderer and falling
  back to defaults on a missing, malformed or blocked store (epic 23, columns, ADR-0015).
- The designer's toolbox column resizes by its inner edge, by pointer or arrow keys, and
  the widths and the inspector's open state persist for the view (epic 23, columns).
- The designer's editor is the canvas frame: back, the flow's name, Run now and Save in
  the header; toolbox, canvas and inspector columns; the inspector always present with an
  empty state; revision history hidden (epic 23, editor frame).
- The flow designer is a tab in the strip and fills the content area; the log, approvals
  and the extension registry stay in the inspector drawer. Its list re-reads on every flow
  fact, so an agent's save shows without Refresh, and its inspector no longer scrolls
  sideways (epic 23, placement, ADR-0016).
- The flow designer opens on a home: the flows with search, a status filter and an Edit on
  each row, and the selected flow's status, trigger, name and description in a flow
  inspector, where a changed name or description saves on leaving the field. Below 640px
  the inspector stacks under the list (epic 23, home).
- A flow may carry a description. `flows.list` returns it over IPC and MCP, and a proposal
  that only changes it shows the change in both diff views; a flow without one keeps its
  revision id (epic 23, flow description).
- ADR-0015: a view's layout state, such as column widths and an open inspector, lives in the
  renderer's local storage under the view's id, so a resize records no fact and asks no
  approval (epic 23, ADR task).
- A design canvas: `make canvas` builds one HTML page per extension being designed, drawn
  from the extension's own components. The flow designer page draws one node design, the
  event design's box and start and end glyphs with the list design's field rows. A node with
  more than one field a side folds them, by default, into one point a side and unfolds them
  smoothly; a node with one field a side always shows it. Every dot answers the pointer: an
  empty one draws a link to a dot on the other side, and a linked one pulls its links along,
  to move them to a dot of the same side or, dropped anywhere else, to remove them. An input
  takes one link, so a new one replaces the old. Holding a linked output still for a second
  draws one more link from it. A link is selectable, and Delete or Backspace removes it; the
  start node stays. A dot a link lands on stays at rest until the pointer leaves it. A menu
  item is that same node card, with a grip, and drags onto the panel's canvas by pointer,
  which works inside a sandboxed frame where native drag and drop does not. The full panel is
  the editor of one flow, with a back arrow to the list of every flow: the list shows a flow's
  details in the same inspector, its status, trigger and an Edit button at the top, its name
  and description below, and each row of the list has its own Edit; a double-click edits too.
  Fields in the inspector rest without a border and show one on hover and focus. The editor holds a toolbox, the canvas and the inspector, with no flow
  details of its own; each side column resizes by its inner edge, by pointer or arrow keys,
  while the canvas keeps its room. The inspector opens and closes only from the header, its
  title bar or Escape, so a click that starts a drag never pops it open, and it swipes in and
  out as the extensions sheet does. It shows the selected node's settings, and the trigger
  editor for the start, so the header keeps only Run now and Save. A menu card fills its
  column. A Tooltip can now open to the right of its trigger, and the icon set has a grip
  (design canvas).
- The inspector sheet swipes in from the right and swipes out on close, while the blur over
  the rest of the frame eases in and out with it; the frame itself stays put, and reduced
  motion gets both without the move (panel motion).
- The chat stack is dropped: the chat, omlx-provider, assistant and context extensions are
  gone; the shell lands on an empty frame with the engine in the inspector, and clicking the
  Settings tab again leaves settings (chat drop).

### 2026-12-07

- Message times read as times, with the formatting the thread sidebar already uses, instead
  of the log's raw instants (chat follow-ups epic).
- The message log follows a streaming reply to its tail unless the reader has scrolled up
  into the history (chat follow-ups epic).
- A chat turn outlives the chat view: the turn's state, its log subscriptions and its stream
  attachment live in a store outside the component, so switching surfaces mid-reply keeps the
  streaming bubble and its stop button (chat follow-ups epic).
- Extensions can be switched on and off from their list row: the switch unloads an approved
  extension and keeps its approval, and loading skips switched-off extensions; the row's
  Revoke takes the approval away. Configure and the per-extension settings page are gone —
  contributed settings sections replaced them (settings-and-extensions epic).
- The settings sidebar divides the app's sections from the contributed ones with a hairline
  (settings-and-extensions epic).
- Extensions contribute settings sections: `contributions.settings` in the manifest lists
  them in the settings sidebar of approved extensions, and the shell renders the bundled
  component or the generic schema form (settings-and-extensions epic).
- General gains a Start minimized toggle: with it on, every start waits in the menu bar
  without a window until the tray opens one (settings-and-extensions epic).
- The extensions list rows expand: the id as the title, status and actions at the right, and
  the version and provenance line collapsed until the row is opened (settings-and-extensions
  epic).
- Appearance offers Follow system: the theme resolves dark or light from the OS and follows
  OS changes; agent proposals word the choice as "Follow system" (settings-and-extensions epic).
- Shrinking the window while the sheet is open pulls the sheet back inside the frame
  instead of leaving it wider than three quarters of the body (floating-sheet epic).
- The inspector sheet's tabs draw the icon each view's extension declares; the Extensions
  tab carries none (floating-sheet epic).
- The sheet never narrows below its 440px floor, and every inspector view fits at it: log
  timestamps stack date over time, long type and trace tokens ellipsize with the full value
  in the title, and drawer tables run dense cells that no long token can stretch
  (floating-sheet epic).
- The inspector sheet resizes by dragging its inner edge or stepping it with the keyboard,
  stopping short of the full frame; the wide mode that covered it is gone (floating-sheet epic).
- While the inspector sheet is open, the content, the sidebar and the footer blur and dim
  behind it (floating-sheet epic).
- The inspector sheet floats: it runs a touch past the content row and carries a per-theme
  sheet shadow (floating-sheet epic).
- The inspector sheet slides in from the right edge (floating-sheet epic); under
  `prefers-reduced-motion: reduce` it appears without the move.
- Epic 22 audit fixes: an agent's preference proposal lists each change in the prompt and
  the approvals view; every installed extension reaches Revoke; open at login starts in the
  menu bar; the footer shows the bound port; the window shows only once painted.
- Settings → Extensions lists each extension as a row with its state, origin and one action,
  and Configure opens `#settings/extensions/<id>` with its settings form and a danger zone
  to revoke (epic 22); the duplicate heading and the flows table left the page.
- Settings → Listener and MCP moves the port without a restart and copies the MCP address
  (epic 22, ADR-0014): a busy port keeps the old socket, a busy start no longer fails the
  shell, and a `system.status` channel feeds the footer's listener chip.
- Settings → General keeps Anvil running with every window closed or quits with the last
  one, opens it at login through the OS, and picks the surface the window opens on, the last
  one by default (epic 22). Tests that redirect the database now get their own `userData`.
- Settings → Approvals toggles the in-window prompt and sets the expiry, never included
  (epic 22, ADR-0014): the gate reads it from app preferences, and the first start copies
  `approvalTtlMinutes` out of `approval-config.json`, which keeps only the class map.
- Settings → Appearance picks dark, light or high contrast (epic 22): the theme paints every
  surface at once, is read before the first paint, and survives a restart, which a new e2e
  journey proves.
- The core keeps app preferences (epic 22, ADR-0014): one typed store with defaults, read and
  saved over IPC (`preferences.get`, `preferences.save`) and MCP (`app.getPreferences`,
  `app.savePreferences`). A save records `app.preferences.changed`; an agent's save waits for
  a human.
- Settings has sections (epic 22): its sidebar lists General, Appearance, Approvals, Listener
  and MCP, and Extensions, and the route carries the section, so the tray and `⌘,` land on
  General. The no-gutter check moved to the strip journey, whose surfaces have no sidebar.
- Where app preferences live (epic 22, ADR-0014, proposed): the core owns one typed store,
  each save records an `app.preferences.changed` fact that every process applies, and the
  port and the approval expiry change without a restart.
- Epic 21 audit fixes: chat reads every page of its log, so threads and messages past the
  first hundred facts show and a new thread appears live; `useFacts` keeps a fact pushed
  while a page is in flight. Tabs leave modifier chords to the app, a thread from seven
  calendar days back shows its date, and the e2e checks for the gutter, New thread and the
  strip's scroll now fail when the behaviour breaks.
- Chat lists its threads in the sidebar (epic 21): each is named by its first prompt and
  ordered by its latest message, New thread starts another, and the chosen thread drives the
  messages. The frame walk now proves the sidebar swap end to end, and a new journey proves
  the Settings gear stays pinned while an overflowing strip scrolls.
- A view's title, order, icon and region live in its manifest only (epic 21, ADR-0013,
  proposed): `defineView` takes the id and the components, so the two halves cannot disagree.
  The surface shortcut limit has one source, and putting off an approval prunes requests that
  stopped waiting from the put-off list.
- The inspector's tabs work from the keyboard (epic 21): one Tab stop, arrows, Home and End
  move between them, and the drawer's panel is named by the tab it shows.
- The e2e gate fetches the Electron binary once before Playwright starts its workers
  (epic 21): a fresh worktree's first run no longer fails every test while workers race to
  unpack it.
- Quitting no longer hangs after an extension file changes: the watcher's stop waits for a
  revalidation already running before the database closes, and an error during quit logs to
  stderr instead of opening a crash dialog that nobody can dismiss.
- Epic 20 audit fixes: a decision that fails after its approval left the list now shows in
  that approval's dialog, with refusals in words; the drawer takes focus, ignores Escape from
  a field, and opens wide for views whose manifest says `opensWide` (the flow designer);
  dialogs keep focus across re-renders; shortcuts wait while a modal is open; the content is
  a `main` landmark again; `⌘` digits also match the physical key.
- The shell docs describe the frame (epic 20): `docs/ui-shell.md` draws the inspector and the
  approval prompt and marks each view's region; the glossary gains surface and inspector; the
  add-view recipe asks for a region and an icon.
- An e2e walk covers the frame (epic 20): the app lands on Chat with no gutter, the strip
  holds no engine view, `⌘,` and `⌘1` swap the content, and `⌥⌘I` opens the drawer that
  holds the engine. The sidebar swap stays unit-tested: no shipped surface declares one.
- A pending approval prompts in the window (epic 20): the header shows a shield with the
  count, the footer a "waiting for approval" chip, and a Notice over any surface opens a
  dialog that approves or rejects the request. Portalled dialogs now take the app's type.
- The engine lives in the inspector (epic 20): log explorer, approvals and flow designer
  declare `region: inspector`, chat stays the one workspace surface, and the drawer no longer
  closes when Escape dismisses a dialog opened inside it. ADR-0012: a view's `icon` is a
  system icon name, and the emoji `menuIcon` is retired.
- The inspector drawer opens over the content (epic 20): the header button and `⌥⌘I` toggle
  it, it lists the `inspector`-region views plus a read-only extension registry, and it
  widens on demand; DevTools moves to `⌥⌘J` so the menu no longer swallows the shortcut.
- The shell is the surface frame (epic 20): the header is the macOS title bar, views are tabs
  in the centred pill with the Settings gear last (`⌘1`–`⌘9`, `⌘,`), and the active view fills
  the sidebar, content and footer slots together; the flat left menu is gone.
- The design system carries the surface-shell mock (epic 20): `@anvil/ui` gains the chrome,
  raised, selected, segment and attention roles, frame measures and a mono stack Chromium
  resolves, plus the frame's components (SurfaceTabs, Drawer, Notice, Sidebar, Message and
  more), all in the gallery; the contrast gate checks 30 pairs per mode.
- The surface-shell design is accepted (epic 20): `.specs/design/` holds the direction
  ("Tempered Quiet"), its plate and the mock every later task builds to. It fixes the new
  token roles, a centred tab pill, icon names for menu icons, the header as the title bar,
  and sentence-case table headers. The `.specs` taxonomy gains the `design/` row.
- ADR-0011 and epic 20 open the shell frame (decision): workspace surfaces become tabs under
  the header, each surface fills the sidebar, content and footer slots; the engine moves to an
  inspector drawer and approvals become notifications. Epic 20 carries the rebuild.
- The installed app loads its extensions (epic 19): the sdk runtime bundle inlines zod, so
  the loader resolves it outside the asar instead of escaping the bundle — from /Applications
  every import failed. `install-local` copies with `ditto`; refused imports log their error.
- v0.1.0: the first packaged release — `.dmg`, tray residency, crash honesty and the smoke
  gate together close epic 19; the release checklist in `.specs/workflow.md` is the procedure.
- The README states v1 and how to install (epic 19): the status line, install/run and release
  instructions, and the update posture — v1 updates by manual reinstall, no auto-update
  machinery, adding it later is additive.
- The packaged-artifact smoke (epic 19): `.scripts/smoke-release.mjs` launches the packaged
  app twice — the first start leaves the schema behind, the second is checked end to end:
  window, log query, webhook answering, MCP listing its tools, an extension capability read
  back through `capabilities.list`, a scheduled flow's fact in the log, and a grep proving no
  build-machine path shipped. `make smoke`, `make install:local` and `make release` (build,
  smoke, tag) join the Makefile, and the release checklist lives in `.specs/workflow.md`.
- Crash honesty (epic 19): an uncaught main-process error shows a dialog and records an
  `app.crashed` fact — critical, under the system source — carrying the stack; a crashed
  renderer restarts into an error state whose Reload reopens the shell, and the fact names
  the reason and exit code. A probe killed the packaged app's renderer and read the fact
  back from the log.
- Where the app keeps its data is documented (epic 19): the fact log, the user's extension
  folder and the optional config files under the per-user application directory, created
  idempotently on first run. A two-start probe over one profile proved the second run reopens
  migrations, approvals and flows without re-applying any of them.
- Tray residency (epic 19): the menu-bar item shows idle, a running flow, or a waiting
  approval, and offers open, settings and quit. Closing every window hides the UI but the
  log, the webhook listener, the scheduler and the MCP mount keep serving, and reopening
  reattaches; the settings panel is a hash route so the tray can reach it without a reload.
  The icons are monochrome templates generated by `.scripts/make-tray-icons.mjs`.
- The packaged app (epic 19): electron-builder wraps the built app plus the shipped
  extensions into `Anvil.app` and a `.dmg`, with an anvil icon generated from a source PNG.
  The package step bundles the sdk as plain JS where the extension loader's import hook
  resolves it — Node refuses to type-strip TypeScript under `node_modules`. The shell creates
  the first-party root only when missing and watches only what can change, so the read-only
  asar no longer breaks startup; publish stays off because v1 ships by manual reinstall.
- The chat journeys run end to end (epic 18): four e2e specs against the built app — select a
  model and stream a reply, stop a turn and keep the partial, post a webhook note into the log,
  and switch the model to switch the next turn's bound capability. The oMLX provider answers a
  local stub server, never a third party, and the binding proof uses a fixture provider whose two
  models answer through two capabilities.
- A run now carries its trigger fact's trace (epic 18): the waterfall of one trace shows the
  whole turn — the prompt and every node it drove — instead of splitting them across two
  traces. Runs started without a trigger (manual, MCP, IPC) still get a fresh trace.
- The webhook intake proof (epic 18): `anvil.sensors` contributes `sensor.record` and the
  `sensor.note` flow — a POST to `/hooks/sensor-note` has its body validated at the edge,
  and the flow's node lands the note as a fact in the thread the sender named. The chat's
  thread is now a stable id, so the conversation survives a restart and an outside sender
  can post into it.
- The chat view (epic 18): `anvil.chat` contributes the conversation surface — the message
  list is a projection of the log (a prompt is a user message, a completed reply an
  assistant one), the model dropdown is fed by direct capability invocations with the
  choice recorded as a `model.selected` fact, sending records `chat.prompt`, and the reply
  streams live over `streams.attach` with an honest partial when a turn is stopped or
  fails. The stop button cancels the run whose trace named the reply stream, so a
  concurrent run cannot borrow it.
- The assistant extension (epic 18): `anvil.assistant` contributes `session.info` and
  `reply.complete` and ships the `agent.turn` flow as a document — a `chat.prompt` trigger
  runs session gathering, context building, the model-routed provider call and the durable
  `reply.completed` record. The session travels by the blackboard; the edges carry the plan,
  the model reference and the reply.
- First-party flows converge after the startup load (epic 18): a flow installs while its
  extension approves, and discovery loads in id order — a flow naming a capability another
  first-party extension provides was rejected and silently dropped. The shell re-saves
  first-party flows once every extension is loaded; identical content is a noop, so a
  steady startup writes nothing.
- The context builder extension (epic 18): `anvil.context` contributes `context.build` —
  it reads the selected model's profile from the `model.selected` fact, pulls the session,
  thread tail and memory layers through the blackboard, orders them fixed-prefix-first, and
  fits them to the profile's budget before emitting `context.built`. The per-model layer
  toggles are settings data keyed by exact model id: profile-driven switching with zero
  name-based inference.
- The log answers for the latest rows (epic 18): the query port and `ctx.listFacts` take an
  `order` — `desc` reads latest-first, so "the active model's profile" is one bounded query
  instead of a walk to the end of the log. Before, every read was oldest-first and a
  capability asking for the newest fact of a type could only page blindly toward it.
- The omlx provider extension (epic 18): `omlx.provider` contributes the first provider
  capabilities — `provider.listModels` and `provider.describeModel` return the served
  models as context profiles, and `provider.chat` streams a completion through the stream
  registry: deltas pushed, `completed`/`failed` closed by the producer, cancellation left
  to the registry. Settings carry the base URL with a local default. Capability ids are
  camelCase — the shared id pattern forbids the plan's underscores.
- Capabilities read their extension's settings (epic 18): `ctx.settings` carries the owning
  extension's saved option values, validated against its schema on every read; the folder
  stamps each registered capability with the extension that declared it. Nothing saved reads
  as `undefined`, and a capability's own parse then fails loudly. Before, settings had no
  path into a run — a provider capability could not learn its base URL.
- Stream chunks reach the view (epic 18): `streams.attach`/`streams.detach` channels and
  `streams.chunk` events — the shell's single fact push generalized into any renderer
  event, and the bridge coalesces chunks on a 50 ms window so a burst is one event. The
  outcome stays a fact: terminal stream facts arrive through `facts.appended`, and the
  durable/ephemeral line is not bent for the renderer.
- Cancelling a run stops its streams (epic 18): a cancelled run now terminates every stream
  it still has open with `stream.aborted` carrying the partial text that arrived, and a node
  failure racing the cancellation closes the run as cancelled, never as failed. Before, a
  stopped stream never reached a terminal fact — the log showed dead runs and the view had
  nothing honest to render.
- Views invoke capabilities directly (epic 18): a new `capabilities.invoke` IPC channel is
  the direct surface the docs promised — the chat view's model dropdown calls
  `provider.listModels` through it, no flow involved. The endpoint pins a fresh trace and
  grants no permissions, the same stance the MCP surface takes.
- Views can write to the log (epic 18): a new `facts.record` IPC channel lets a view append
  a fact under the registered source `view`, through the bus — so the fact, or the rejection
  that stands in for it, reaches every window's live tail like any other. Without the door a
  view could only read; the chat prompt had no path into the log at all.
- Capabilities see the trigger fact and can query the log (epic 18): the call context now
  carries `triggerFact` — the fact whose arrival started the run — and a read-only
  `listFacts` query over the event log, and the engine hands the trigger fact to every node
  capability. Before, no capability could read the payload that triggered its run or the
  log tail a context builder needs: node params stay static, and edges carry only upstream
  outputs.
- Extensions declare their own fact types (epic 18): `contributions.factTypes` in a
  manifest now register into the type registry on load and leave it on unload, so an
  extension's facts pass the log's registration check. Before, the manifest accepted the
  declaration and nothing consumed it — every extension's fact types were rejected as
  unknown. A type another extension already declared refuses the load before anything
  registers.
- The Flow designer opens in the built app (epic 17): its extension folder now ships the
  runtime module discovery requires. Without it the folder classified invalid, the menu
  never listed the designer, and the view stayed unreachable outside development.
- The designer creates flows (epic 17): New flow opens a draft — a generated namespaced id,
  an editable name, a manual trigger, an empty graph — which lives only in the workspace
  until Save writes its first revision. The document header carries the name and the id; the
  name is read-only on a proposed head, because the document is.
- The designer reviews agent proposals (epic 17): a proposed flow's notice carries Review
  proposal, which opens the pending activation approval — who proposed it, when it expires,
  and the diff against the newest revision still marked active, the document the engine runs
  today. Approve and reject route through `approvals.decide`, the same door the approvals
  view uses; a decision closes the review and reopens the flow from a fresh listing, so the
  notice disappearing is the feedback.
- Agent flow saves now wait for a human (epic 17): `flows.save` over MCP stamps the
  caller's origin, and a gated agent save comes back with the id and expiry of a pending
  `flowRevision` approval a human decides. Nothing in the engine created that approval
  before — the subject existed, a decision executed it, and the only propose site was the
  decision itself — so an agent's proposal could never reach the approvals review. A noop
  re-save proposes nothing, a human origin executes straight through the gate, and an
  extension install, which carries no origin, keeps its shape.
- The designer runs flows and shows the waterfall (epic 17): Run now starts the head over
  `flows.run`, and while the run executes the bus moves a status line — the `flow.run.started`
  fact names the trace, every later fact of that trace replaces the line — until the usecase's
  answer lands, and the answer is the final word. Completion opens the trace in the waterfall.
  The waterfall itself moved to `@anvil/ui` (`TraceWaterfall`, `buildTraceTree`), so the
  designer and the log explorer draw a trace with one definition; the log explorer keeps its
  own fact-details panel. `@anvil/ui` now depends on `@anvil/sdk` for the fact wire type.
- The designer saves and keeps history (epic 17): edits mark the working document dirty,
  and Save writes it through `flows.save` — the bridge stamps the author, so a designer
  save lands on the active head, and a rejection shows the gate's own reason while the
  working document stays as it was. The revision history lists every revision newest
  first with author, status and date; selecting one diffs it against the working document
  — what reverting would change — and reverting moves the head to that revision, taking
  its status. The structured diff moved to the sdk (`diffFlows`), so the designer and the
  approvals review compare two documents with one definition instead of two.
- The designer edits triggers (epic 17): a trigger bar above the canvas shows the head's
  trigger, and Edit opens a per-kind editor — event type with a JSON filter, http method,
  path and query/header/body field rows, cron expression with a plain-words preview and
  time zone, once instant picker, manual with nothing to configure. Edits land in the
  working document live; the save gate stays the authority on validity. The cron preview
  describes only the shapes people actually write and stays silent rather than guess at
  anything else, because the scheduler has no forward evaluation to ask for next fires.
  `Input` and `Select` gained an `ariaLabel` for controls that sit in rows without a
  visible label.
- The designer's edges are typed (epic 17): a connection is validated by the same
  `findEdgeTypeProblem` comparison the engine runs at save and at run start, so a refusal
  drawn on the canvas and a failure at runtime cannot drift apart — the refusal shows the
  engine's own reason over the canvas and the edge never lands. Nodes carry one handle per
  declared input, one per named output and a whole-output handle; a binding node's input
  handles come from the `$input.*` paths it walks, and a binding's side of an edge proves
  nothing at design time exactly as the engine treats it. Edge labels show the carried
  field, and edges delete by selection like nodes do.
- The designer edits (epic 17): a capability palette — grouped by namespace, each entry
  carrying its description and input summary — drops nodes onto the canvas, and the
  inspector edits the selected node: `SchemaForm` parameters from the capability's input
  schema minus the inputs edges already supply, a binding-mode toggle for dynamic-binding
  nodes (the expression editor documents the two sources the engine actually resolves,
  `$input.*` and `$fact.*`), and the provides/consumes blackboard editors with a
  not-provided-anywhere warning. Node placement is ephemeral: the document carries no
  positions, so the canvas keeps dragged and dropped placements as view state and re-derives
  the layout when the graph shape changes.
- The flow designer opens (epic 17): a first-party view lists every flow — head status,
  search, status filter — and draws the head document's graph on an `@xyflow/react`
  canvas, nodes laid out left to right by dependency depth because flow documents carry
  no positions and the same document must open the same way. `flows.list` gained
  `headRevisionId`: the listing named the active revision (the diff's "before") but not
  the head's own, so a proposed flow's document was unreachable from the renderer.
- The flow designer's foundation (epic 17): one shared edge-type comparison —
  `findEdgeTypeProblem` in the sdk — is the type check at design time, at save and at run
  start, so a designer refusal and a runtime failure cannot drift apart; a binding node's
  edges pass, its capability resolving only at runtime. Six IPC channels open the
  designer's data path: `flows.save` (the bridge is the human surface, so a save lands on
  the active head), `flows.run`, `flows.cancel`, `flows.listRevisions`, `flows.revert`, and
  `capabilities.list` with the schemas serialised for the forms and the edge check.
- The agent decision executes what it approved (epic 16): `DecideApprovalUsecase` ran the
  frozen action under the decider's origin, so a decision by a freed class map re-proposed
  the action — an approval of an approval that never executed, and the tool still answered
  `decided`. The decision is the routing: the frozen action now runs under human authority
  whatever the decider was, and `decidedBy` stays an attribution on the facts. Both doors
  are proven over the MCP surface: the default map refuses the agent decision and the
  Approvals view's decide saves the settings; a freed map lets the agent decide through the
  tool and the settings land (epic 16).
- The MCP surface is documented as built (epic 16): `docs/mcp.md` records the seventeen
  tools, the two mounts, the auth posture (loopback bind, optional `ANVIL_MCP_TOKEN`
  bearer) and the allowlist policy; `.mcp.json.example` is the committed client config for
  external agents.
- The MCP HTTP mount (epic 16): `/mcp` joins the webhook on the shared localhost
  listener — one port, two doors. A raw mount table sits ahead of the DTO fallback, and
  the bounded body reader is shared, so both doors keep the same memory bound. Each
  session gets its own server carrying the client's name as origin; an optional bearer
  token (`ANVIL_MCP_TOKEN`) refuses unauthenticated clients, the documented loopback
  default being none. An external client's journey runs over a real socket: list the
  surface, emit, save proposed, and a run that cannot fire (epic 16).
- The MCP tool surface (epic 16): `McpEndpoint`, built on `@modelcontextprotocol/sdk`,
  exposes the v1 tools — capabilities, flows, log, events, extensions, schedules, approvals —
  over the same usecases the IPC endpoint rides, with the caller's origin stamped into every
  fact and proposal and emitted facts recorded under the new `mcp` source. Tool schemas derive
  from the port and channel contracts, never hand-written; the in-process mount serves the
  app's own models the identical surface over a linked transport pair, no network involved.
- The parity gate (epic 16, ADR-0007): a new `DRIVING_PORTS` registry is walked against the
  tool catalog — a port missing from both the tools and the reviewed `MCP_PARITY_ALLOWLIST`
  fails the build, and so does an allowlist entry whose port has since gained a tool, so the
  list cannot rot into a dump. A drift test fails when the composed surface grows a key the
  registry does not know (epic 16).

### 2026-12-06

- The approval journeys and their docs (epic 15): the e2e walks the acceptance path end to
  end — an agent proposes an activation through the v1 agent surface, a human sees the
  proposal in the Approvals view, reads the revision diff, decides; approve executes and the
  decision and activation land in the log as facts, reject leaves the head parked and the
  proposal inert. `docs/mcp.md` records the shipped gate semantics — the class map as the
  single source for "what needs a human" — and `docs/flows.md`, the glossary and the views
  table sync with it (epic 15).
- Critical approval notifications (epic 15): a `critical`-priority `approval.pending` fact —
  exactly the `humanAlways` class — fires a system notification naming the proposing agent and
  the proposal; the predicate is pure and tested, the Electron call stays a thin line in the
  fact push path, and every other fact stays silent (epic 15).
- The approvals view (epic 15): a first-party `extensions/approvals` extension contributes
  the Approvals screen — the pending queue (subject, origin, age, expiry) with approve and
  reject over `approvals.decide`, refreshed by every `approval.*` fact while it sits open.
  A flow proposal opens a structured diff against the document the engine runs today:
  `flows.list` now names the active revision behind a moved head, and `diffFlows` compares
  name, trigger, nodes by id and edges — added, removed, changed — as data, never as text
  (epic 15).
- The approvals bridge (epic 15): three channels join the contract — `approvals.list`
  (pending proposals, field by field, the payload snapshot never crossing),
  `approvals.decide` (approve / reject, with the gate's refusals), and
  `flows.getRevision` (a revision's document, for the proposal diff view). The endpoint
  maps every answer field by field, and the client re-validates what crosses into the
  renderer, so a view can never hold a shape the contract does not promise (epic 15).
- Critical interrupt and the test agent surface (epic 15): a critical-priority fact the
  interrupt policy names cancels the live runs the policy admits, through the same
  `CancelRunUsecase` the human stop uses — the interrupt is free (latency matters) and the
  engine's `flow.run.cancelled`, carrying the fact that triggered it, is its log. The policy
  is configuration (`interrupt-policy.json`, `ANVIL_INTERRUPT_POLICY`): which fact types may
  interrupt and which flows may be interrupted, fail-closed to nothing. The v1 agent surface
  is a script (`.scripts/test-agent.ts`, run with `tsx`): an agent client walking the app's
  database through the same usecases epic 16's MCP server will expose — its proposals land
  in the app's pending list for a human to decide (epic 15).
- Approval gate usecases (epic 15): the gate service routes every operation by class and
  origin — `free` executes, `gated` and `humanAlways` from an agent become pending
  proposals (critical priority for `humanAlways`) — while `RequestApprovalUsecase`,
  `DecideApprovalUsecase` and `ListApprovalsUsecase` carry a proposal through to a
  decision: approve executes the frozen action (a revision activation, a settings save, a
  revoke, or a class-map write), reject executes nothing, and expired or already-decided
  requests are refused. `ActivateRevisionUsecase` and `SaveExtensionSettingsUsecase` route
  agent origins through the gate and hand back a pending reference; proposal, decision and
  outcome share one traceId, so the whole waterfall renders in the trace view (epic 15).
- Approval gate groundwork (epic 15): the `ApprovalRequest` domain type (subject —
  flow revision, settings change or operation — origin, TTL, payload snapshot), the
  operation class map (`free` / `gated` / `humanAlways`, fail-closed on unknown
  operations) as configuration with documented defaults, the four `approval.*` fact
  types with a new `approval` source, a file-backed config port, and the
  `approval_requests` table behind a new store port and SQLite adapter (epic 15).
- Docs and deviations (epic 14): `docs/ui-shell.md` marks the shell contract
  implemented and documents the view API as the extension-author contract —
  manifest contributions mirroring `defineView`, the first-party-only component
  registry, `useFacts` data access; `docs/capabilities.md` drops the stale
  "views stay opaque" wording and its example now shows both artifacts, module
  and manifest. The epic's deviations (node:sqlite driver, two-artifact views,
  shell-provided settings surface, server-owned validation, and the rest) are
  recorded in the plan.
- E2e journeys (epic 14): six journeys run against the built app — the shell window
  with its menu, the settings surface with both empty states, the log explorer showing
  live startup facts, a seeded log paged (the first page is exactly the default limit;
  load more extends it), a seeded trace waterfall (nesting under parent spans, the
  critical rejection highlighted, offset labels), and the approve journey: a pending
  extension dropped into the external root, found via a new Refresh control, approved,
  and active without a restart. Seeds write straight into the log the app migrated,
  behind a busy timeout so they cannot race the startup writes (epic 14).
- Settings and extensions surface (epic 14): the shell's Settings button opens a real
  surface — installed extensions with their status (active/approved/pending/invalid),
  approve / re-approve / revoke actions, a per-extension settings form rendered by
  `SchemaForm` from the schema that crossed the bridge serialised (the save usecase
  owns validation and its reason is the error shown), and the flows list with head
  statuses. `SchemaForm` gained a `jsonSchema` mode for exactly this, and a new
  `flows.list` channel with `ListFlowsUsecase` feeds the list; e2e opens settings
  through the real bridge (epic 14).
- Log explorer and the shared facts view (epic 14): the validating IPC client moved
  into the sdk (`createIpcClient` + a registered singleton the renderer wires once at
  startup), and `useFacts(query)` in `@anvil/sdk/react` wraps query, keyset paging and
  the live `facts.appended` subscription — tail appends filtered by a client mirror of
  the log's own filter semantics. The first real view, `extensions/log-explorer`, is a
  views-only extension: type/source/trace/time filters with a debounce, critical
  rejections highlighted, a per-row detail drawer and a trace waterfall nested under
  parent spans; e2e clicks the menu entry through to the startup fact that approved
  it. Table rows became keyboard-interactive and Input gained `datetime-local`.
- Shell layout and view mechanism (epic 14): the default route is now the shell —
  a left menu built from approved extensions' view contributions (ordered,
  icon-capable), a pinned settings button, loading/empty/error states in the
  content region and a view-supplied footer. The sdk gains `defineView` and a
  shaped `views` contribution; `defineExtension` no longer demands capabilities
  (the manifest decides contributions, and the loader refuses an extension that
  contributes nothing). Listings carry each extension's version and views, and
  the window finally loads its preload bridge — the scaffold's was never wired —
  so e2e now exercises shell, bridge and endpoint together.
- The shell runs the real core (epic 14): main composes it at startup — a
  userData database (`ANVIL_DB_PATH` overrides), first-party extensions
  auto-approved, approved ones loaded, webhook, scheduler and folder watcher
  started — and serves every IPC channel; preload is a thin transport under a
  contract-validated renderer client, and a renderer-boundary gate fails any
  core, electron or node import in renderer or preload. E2e launches
  hermetically: temp database and roots, ephemeral webhook port.
- SQLite driver swapped (epic 14): `SqliteDatabase` now runs on Node's built-in `node:sqlite`
  instead of better-sqlite3 — Electron's Node ships `node:sqlite` natively, while
  better-sqlite3 is a native module needing a per-Electron rebuild (ADR-0003's warned-about
  negative). Every core test passes against the new driver; the shell can now compose the
  real core in the main process.
- IPC surface (epic 14): typed channel contracts in the sdk (`ipcChannels`/`ipcEvents`,
  zod on both ends), `IpcEndpoint` — the renderer's driving adapter over the same usecases
  MCP will translate (ADR-0007) — and `ListFactsUsecase`: bounded keyset reads whose
  hasMore probe stays under the store ceiling, so a full page never claims to be last.
  Contract tests round-trip every channel against the real composed graph (epic 14).
- Design-system docs synced: `docs/ui-shell.md` describes the three token files, the theme
  mechanism, the component set, the contrast pairs and the token boundary rule; the `ui:`
  hint convention is documented as the extension-author contract with a `.meta()` example.
  The epic-13 plan records its deviations (scales in the semantic layer, opaque hex roles,
  dark as the `:root` default, Dialog-as-sheet, Tag-as-badge, secret resolution deferred to
  settings storage) and its tasks are checked (epic 13).
- Gallery route: `#gallery` renders every component in every state — buttons, all
  form controls with their error/disabled/loading variants, tag tones, cards,
  lists, a facts table with tooltip ids, tabs, dialog and sheet, progress,
  empty and error states — plus three sample zod schemas rendered as live
  forms, with a light/dark/high-contrast switcher on top. The default route
  keeps the scaffold and links to it (epic 13).
- Schema→form renderer: `SchemaForm` walks any zod schema via
  `z.toJSONSchema()` and emits design-system controls for every supported
  shape — string, number, boolean, enum, url, date, nested group, array of
  scalars — with labels and descriptions from the key and `.describe()`, zod
  issues shown as field errors, secret fields masked, and a documented `ui:`
  hint escape hatch (widget, order, width) carried on the schema via
  `.meta()`. The single `useSchemaForm` hook holds the state: controlled
  values, dirty tracking, re-validation on change, submit/cancel. The matrix
  test proves one schema of every type renders the right control and
  validates without per-schema UI code (epic 13).
- Display and feedback components: Tag (a tone is the badge use), Card,
  List/ListItem, Table, Tabs, Spinner, ProgressBar, EmptyState, ErrorState,
  Tooltip and Dialog — a side-placed Dialog is the sheet — each tested for
  the states a design system is judged by: closed and open, hover and focus
  reveal, selected rows, empty bodies, focus restored on close (epic 13).
- Form controls: Button (primary/secondary/ghost/danger, with disabled and
  loading states), Input, Textarea, Select, NumberField and Toggle — each in
  its own folder over a shared Field frame that binds label, description and
  announced error to the control, each with jsdom tests covering its states
  (epic 13).
- Design system tokens in three layers — `primitives.css` (raw palette),
  `semantic.css` (named roles per mode: dark as the `:root` default, light,
  high-contrast), `component.css` (bindings) — with `tokens.css` as the entry
  the shell imports. `ThemeProvider` switches modes via `data-theme`.
  Components consume semantic roles only, enforced by
  `.scripts/check-token-boundary.mjs` wired into `make lint` (epic 13).
- Contrast gate extended to the real token set: every semantic pair components
  put text or meaning on — text on window/panel/field, labels on accent,
  danger and success text, field borders, focus rings, accent identity —
  checked in all three modes against WCAG 2.2 AA (4.5:1 text, 3:1 non-text)
  (epic 13).
- Trigger docs: `docs/triggers.md` marks `cron`/`once` live — five- or six-field cron, the
  `tz` field and its DST semantics, the 5-minute missed grace, the overlap guard, the
  spent `once`, and the manual fire riding the same fact — and the epic-12 plan records its
  deviations, including why there is no `SchedulerPort` (epic 12).
- `ScheduleConsumer`: the schedule-side trigger — registrations re-sync from active heads
  on every flow lifecycle fact, dues become `schedule.fired` facts, and the fire path is
  fact → consumer → run, identical in shape to the event trigger. A fired `once` marks its
  revision spent and deregisters itself; a once past a 5-minute grace (configurable) is
  recorded as `schedule.missed` instead of firing late; a fire whose previous run is still
  active is recorded as `schedule.skippedOverlap` rather than double-starting (epic 12).
- Schedule management: `ListSchedulesUsecase` derives the active registrations from the
  flow store (active heads with a cron or once trigger, once ones annotated spent), and
  `RunScheduleNowUsecase` fires one manually through the same `schedule.fired` fact a tick
  takes — the consumer cannot tell them apart, so the overlap guard is identical by
  construction. `RunRegistry` now tracks which flow each live run belongs to, so a schedule
  can ask "is this flow already running?" (epic 12).
- `NodeCronScheduler`: the timer half of the schedule surface — holds registrations, ticks
  at one-second granularity, matches cron fields against wall-clock time in the schedule's
  timezone (a DST-skipped time never fires; an ambiguous time fires once), resolves `once`
  instants in their timezone, and hands due schedules to a handler. It holds no facts, no
  store and no policy — what a fire means belongs to the driving adapter (epic 12).
- One cron bounds table (`domain/CronFields`) now backs both save validation and scheduler
  matching; the six-row table had misaligned five-field expressions, which would have let a
  five-field hour above 23 through save (epic 12).
- Schedule fact vocabulary: the `scheduler` source and `schedule.fired` / `schedule.missed` /
  `schedule.skippedOverlap` fact types join the registries — the scheduler appends facts like
  any emitter (ADR-0006) (epic 12).
- Save-time trigger rules: a cron expression may carry five fields (minute granularity) or six
  (second first), a schedule trigger may name an IANA timezone, and a `once` instant must
  parse — each refusal lands as `flow.rejected` before anything is written (epic 12).
- Spent marker: the flow store gains `markRevisionSpent` / `isRevisionSpent` over a new
  `spent_revisions` table — a fired `once` trigger leaves its revision marked spent, so it
  never re-fires after reboot (epic 12).
- Schedule triggers (`cron`, `once`) carry an optional `tz` field — an IANA timezone the
  schedule is evaluated in; without it the system timezone applies (epic 12).
- The `http` trigger now declares `query`, `headers` and `body` field shapes — field names
  mapped to primitive types — so a flow document stays data and the edge derives the zod
  schemas at validation time (epic 11).
- Webhook docs: `docs/triggers.md` marks the `http` trigger live — declared fields are
  required and typed, the edge derives zod from the declaration, one localhost listener on
  port 43117 by default, fire-and-forget with correlation ids deferred — and the epic-11
  plan records its deviations (epic 11).
- `WebhookEndpoint`: the http-side trigger — the route table rebuilds from active heads on
  every flow lifecycle fact, calls validate at the edge against the trigger's declared
  query/headers/body shapes, and accepted calls record `trigger.matched` then start a run
  fire-and-forget with the payload riding along as the trigger fact. Refusals answer
  404/400/413 with a `trigger.rejected` fact naming the failed field; two active flows
  claiming one route leave it to the lower flow id and record `webhook.routeCollision`
  (epic 11).
- Audit fix: the extension watcher test carries an explicit 15 s timeout — vitest's 5 s
  default killed it mid-wait while FSEvents lagged under parallel load (epic 10).
- `HttpListener`: the socket half of the webhook surface — one localhost port (default
  43117, configurable), a body bound that stops buffering at the cap (default 1 MiB,
  configurable), requests handed to the driving adapter as boundary DTOs; proven against
  a real server with real fetch calls (epic 11).
- Webhook fact vocabulary: the `webhook` source and `trigger.matched` / `trigger.rejected` /
  `webhook.routeCollision` fact types join the registries, and a flow save that claims an
  `method + path` another active flow already owns is refused with `flow.rejected` — the
  route table never has to choose between two active flows (epic 11).
- Audit fix: a hexagon test proves the api-mismatch refusal lands as an
  `extension.loadRejected` fact — the approval stands, the capability never registers
  (epic 10).
- Extension settings: `GetExtensionSettingsUsecase` / `SaveExtensionSettingsUsecase` —
  values are validated against the module's zod schema on every read and every write; a
  stale or hand-edited row is refused loudly, an invalid save writes nothing, and an
  extension without a schema is refused on save. `docs/capabilities.md` now marks the
  extension lifecycle implemented (epic 10).
- Extension lifecycle: `RevalidateExtensionUsecase` re-checks a loaded extension against
  its approval after a folder change — diverged bytes, or a broken folder, deactivate it
  and it awaits re-approval as `pending`. `ExtensionChangeConsumer` is the dev watch: a
  debounced recursive `fs.watch` per root that fires the revalidation; it watches the
  realpath but maps event paths back onto the caller's root, so directories match what the
  loader stored. A changed file unloads the extension, and re-approval reloads it (epic 10).
- Shipped-flow install and deactivation: approval carries the folder's `origin` — a
  first-party extension's shipped flows install as `active` heads, an external one's as
  `proposed` (inert until epic 15 gates activation), and the `flow.saved` fact carries the
  installing extension's id. `DeactivateExtensionUsecase` takes an extension offline —
  capabilities leave the registry, shipped flows go `inactive`, the approval stands — and
  revoke routes through it, so a revoked extension no longer leaves flows firing at
  deregistered capabilities (epic 10).
- Extension approval and discovery: `DiscoverExtensionsUsecase`, `ApproveExtensionUsecase`
  and `RevokeExtensionUsecase` — discovery scans roots and reports each folder invalid,
  pending or approved (approved only while the pinned hashes match the bytes on disk),
  recording `extension.invalid` for a broken drop instead of crashing the scan; approval
  pins the exact bytes (`extension.approved`) and then loads them (`extension.loaded` /
  `extension.loadRejected`), the approval standing even when the load is refused; revoke
  unloads, unpins and records `extension.revoked`. The `extension` source and the five
  fact types join the registries, and `FolderRead` now carries the parsed manifest, so
  manifest parsing lives once, in the folder adapter (epic 10).
- Extension loader: `ExtensionFolderPort` + `FilesystemExtensionFolder` — reads an
  extension folder's exact bytes once, hash-checks them against the approval registry,
  negotiates the sdk api major, and imports the buffered module through a data-URL with
  resolve hooks mapping `@anvil/sdk` to the host sdk, so a file changing after hashing
  cannot swap the loaded code; unapproved, changed, mis-versioned, invalid or
  over-permissioned folders are refused results, never loads; capabilities register into
  the registry, and `unregister` + `unload` drain it again (epic 10).
- Extension stores: the `approvals` and `settings` tables join the single database
  (ADR-0003), behind `ApprovalStorePort` — hash-pinned approval records, re-approval moves
  the pin, revocation deletes — and `SettingsStorePort`, per-extension option values as
  opaque JSON that the store never validates (epic 10).
- Extension contract (sdk): `defineExtension` validates what an extension module
  default-exports — namespaced id, semver version, caret api range, known permission
  tokens, zod settings, capabilities from `defineCapability` — and
  `extensionManifestSchema` parses the declarative half of an extension (id, version, api,
  permissions, contributions: capability ids, views, shipped flow documents, declared fact
  types). The sdk re-exports `z` so an extension imports one package; the type-only
  `defineExtension` placeholder is gone (epic 10).

- Flow error policy and scale: a node may declare `onError: "retry"` — the capability gate
  invocation retries up to three attempts with a 100 ms backoff — and `onError: "errorEdge"`,
  parsed and validated but not yet executable (the node fails with an explicit message); a
  1000-node chain runs end to end in ~150 ms as a perf smoke, and `docs/flows.md` +
  `docs/triggers.md` now describe the shipped execution and mark event/manual live with
  http/cron pending (epic 09).
- Event triggers go live: `FactConsumer` (the first driving adapter, built by the new
  `composedDriving`) subscribes to the bus, feeds every fact to `TriggerMatcher`, and starts
  a run per match — one fact fans out to every active flow whose event trigger matches, and
  a fact nothing watches starts nothing (epic 09).
- Flow engine: `StartFlowRunUsecase` runs an active head revision — the run opens before
  graph validation so an unsound graph fails as a started run, nodes invoke through the
  capability gate in dependency order with one shared blackboard and one abort signal, edges
  deliver outputs or named fields, `$input` / `$fact` bindings resolve to capability ids and
  an unresolvable one fails the node, and every step lands under one fresh traceId as a
  waterfall; `CancelRunUsecase` fires the signal and the engine closes the run with its last
  completed node; graph validation moved into `FlowGraphService`, shared with save (epic 09).
- Capability gate injection: `InvokeCapabilityInput` accepts a run-scoped `Blackboard` and an
  `AbortSignal`; without them the gate keeps its per-invocation blackboard and a signal that
  never fires. `CallContext.signal` lets a long invocation observe run cancellation (epic 09).
- Trigger matcher: `TriggerMatcher` answers "which active flows want this fact?" — event
  triggers match by type pattern or exact type plus an optional partial payload filter;
  several matches are returned because fan-out is by emission. The bus and the matcher now
  share one `matchesFactTypePattern` rule (epic 09).
- Flow run facts: the `FlowRun` domain type and the seven execution fact types —
  `flow.run.started` / `completed` / `failed` / `cancelled` and `node.started` /
  `finished` / `failed` — registered at composition, so a run's whole timeline can render as
  a waterfall from one traceId (epic 09).
- Flow docs and scale: `docs/flows.md` versioning now matches the implementation (a re-save
  is a no-op, revert points the head at an existing revision, the head is the flow's current
  shape), `docs/triggers.md` shows the `kind` discriminator the union carries, and a 1k-
  revision test keeps history query and head resolution bounded (epic 08).
- Flow lifecycle: `ActivateRevisionPort`, `RevertToRevisionPort`, `DeactivateFlowPort` and
  their usecases — activation moves the head to a revision and marks it active (the approval
  decision itself is a fact), revert points the head back at an existing revision so history
  is never rewritten and the head takes the target's status, deactivation marks the head
  inactive so epic 11/12 can deregister its trigger; unknown targets record `flow.rejected`
  (epic 08).
- Flow save: `SaveFlowPort` + `SaveFlowUsecase` — validate the document (schema, node
  capabilities against the registry, edge endpoints, binding paths, cron parse), append a
  revision whose status follows the author (agent → `proposed`, human → `active`), move the
  head unless the content is already there, and record `flow.saved` / `flow.rejected` under
  the new `flow` source (epic 08).
- Flow store: `FlowStorePort` + `SqliteFlowStore` — immutable content-addressed revisions
  (SHA-256 of canonical JSON with stable key order, so identical content hashes to one id)
  behind a mutable head pointer; `INSERT OR IGNORE` dedups a re-save, the first write of a
  revision wins and is never updated, and a forward-only migration adds the `flow_revisions`
  and `flows` tables (epic 08).
- Flow schemas: `packages/sdk` gains the flow document as zod — `flowSchema`,
  `flowNodeSchema`, `flowEdgeSchema` and the `triggerSchema` discriminated union
  (`event` | `http` | `cron` | `once` | `manual`) with their inferred types, one
  definition designers, MCP and extensions share (ADR-0008); the namespaced-id pattern
  is now one exported constant behind capability and flow ids alike (epic 08).
- SDK packaging: `@anvil/sdk` version 1.0.0 carries the `api: "^1"` contract (negotiation
  lands in epic 10); the ctx surface docblocks point at the invoke gate that assembles them,
  and `docs/capabilities.md` marks what is code-level now vs file-level in epic 10 (epic 07).
- Capability gate: `InvokeCapabilityPort` + `InvokeCapabilityUsecase` — resolve, validate
  input, check declared permissions against the caller's grants, run with the full
  `CallContext` (blackboard, bus, streams, logger), validate output; every outcome records
  as `capability.invoked` / `capability.rejected` / `capability.failed` under the caller's
  trace, and `system.echo` / `system.now` register at composition as reference capabilities
  (epic 07).
- Blackboard: the run's data object as an application service — `provide`/`use` resolve a
  key once per run (the in-flight promise is the cache unit, so racing consumers share one
  factory call), `set`/`get` hold ephemeral state, and a failed resolution is dropped so a
  later consumer retries (epic 07).
- Capability registry: `CapabilityRegistryPort` and the `InMemoryCapabilityRegistry` driven
  adapter — register refuses a duplicate id, `get` resolves by id, `list` filters by declared
  permission; core now imports the capability contract from `@anvil/sdk` (epic 07).
- Capability contract: `packages/sdk` gains the `defineCapability` runtime — define-time
  refusal of a malformed id, non-zod schemas, unknown permission tokens and a missing run —
  plus the `CapabilityDescriptor`, `RegisteredCapability` and `CallContext` types and the
  permission token vocabulary (epic 07).

- Audit fix: `openStream` now refuses the stream when the log refuses `stream.started`
  instead of leaving a zombie handle, and an aborted stream records the whole arrived text
  as its partial, past the buffer cap or not (epic 06).
- Streaming docs: `docs/streaming.md` and `docs/architecture.md` now match the
  implementation — async `openStream`, registry-recorded start/terminal facts, `ctx.attach`
  instead of `bus.attach`, and `cancelStream`-driven cancellation; the ≤4-rows claim cites
  the hexagon test that enforces it (epic 06).
- Streaming SDK: `packages/sdk` types the capability stream surface — `openStream` /
  `attach`, the `StreamProducer` handle and its completed/failed `StreamOutcome`; types
  only until the extension engine lands in epic 07 (epic 06).
- Streaming performance: a 10 000-chunk test proves registry memory stays bounded by the
  buffer cap (late-attacher replay is exactly the cap, eviction counted in the terminal
  fact), per-chunk delivery p95 stays under 50 ms, and no chunk is lost to a bus subscriber
  or an attached iterator (epic 06).
- Streaming composition: the five stream fact types and the `stream` source are registered
  at boot and the `StreamRegistry` is wired into `composedUsecases`; the hexagon test
  proves the log math against real SQLite — 4 000 chunks write exactly `stream.started` +
  `stream.completed`, every chunk arrives as a signal, a mid-stream attach replays then
  goes live, and cancel ends the iterator with the partial (epic 06).
- Streaming crash honesty: `StreamRegistry.incompleteStreams()` pages the log for
  `stream.started` facts with no terminal fact and reports them incomplete — no cleanup
  writes; the absence is the record (epic 06).
- Streaming attach: `StreamRegistry.attach(streamId, { fromSeq })` returns an async iterable
  that replays the per-stream buffer from a cursor, then delivers live chunks, and ends when
  the stream reaches a terminal — late attachers catch up, concurrent attachers all receive,
  and a terminal closes every iterator without a hang (epic 06).
- Streaming registry: a `StreamRegistry` that opens streams (recording `stream.started`),
  pushes chunks as signals with a bounded per-stream buffer (oldest evicted past the cap,
  counted in the terminal fact), enforces exactly one terminal per stream
  (`stream.doubleTerminal` on a second attempt), and cancels via `cancelStream` (aborted with
  the buffered partial, producer `AbortSignal` aborted) (epic 06).
- Streaming domain: the stream handle, chunk, terminal and meta types, plus the
  stream.started / completed / aborted / failed / doubleTerminal fact types and the `stream`
  source (epic 06).
- Audit fix: the bus surfaces a failed recording of its own failure fact through the console
  instead of leaving an unhandled rejection (epic 05).
- SDK bus surface: `packages/sdk` types `ctx.emit` / `ctx.broadcast` as a `CapabilityBus` —
  durable facts answered recorded-or-refused, ephemeral signals; types only until the
  extension engine lands in epic 07 (epic 05).
- Event bus docs: `docs/event-log.md` gains a Dispatch section recording the delivery
  semantics — synchronous dispatch within emit, handler isolation, overrun detach
  (epic 05).
- Event bus composition: the bus is constructed with the record usecase and its failure facts
  and `bus` source registered at boot; the hexagon integration test proves a recorded fact
  reaches a live subscriber in the same call, a broadcast signal writes no log line, and a
  handler error lands as a fact under the originating trace (epic 05).
- Event bus: an `EventBus` service that emits facts (recorded through the gate, then dispatched
  inline to matching subscribers) and broadcasts signals (dispatched only, never logged), with
  typed subscriptions, handler isolation that records `bus.handlerError`, and a backpressure
  guard that detaches overrun subscribers with `bus.subscriberOverrun` (epic 05).
- Event bus domain: the bus message types (`FactMessage`, `SignalMessage`), the subscription
  filter, and the `bus.handlerError` / `bus.subscriberOverrun` fact types the bus records its
  own failures through the write gate (epic 05).
- Event log contract tests: query filters combine by intersection — a prefix glob narrowed by
  source and trace returns exactly the matching facts (epic 04).
- Event log composition: registries seeded at boot and the graph wired in
  `composedDriven`/`composedUsecases`; an end-to-end hexagon test proves rejections,
  projection advance and rebuild, and 10k-fact query p95 under 50 ms (epic 04).
- Event log projections: derived state is a pure fold over facts, checkpointed per projection
  in `projection_checkpoints`, advanced incrementally or rebuilt from zero (epic 04).
- Event log write gate: RecordEventUsecase validates type, source and payload, and records
  refusals as `log.*Rejected` facts instead of dropping or throwing (epic 04).
- Event log storage: SqliteEventLog with forward-only migrations, ULID ids and keyset
  queries, proven by contract tests against real SQLite (epic 04).
- Event log domain: the Fact shape, the type and source registries, and loud duplicate
  registration (epic 04).
- `HANDOFF.md` removed; its durable owner-work rules now live in `.specs/workflow.md`
  (epic 03).
- Dry-run slice: the core domain declares the `system.ping` fact type and the fact-type
  namespace rule, with colocated tests; the written rules were exercised end to end
  (epic 03).
- `skills/` recipes landed: add-capability, add-trigger-kind, add-view, add-extension,
  write-adr, compact-changelog; the glossary now pins manifest and port (epic 03).
- New gates: the AGENTS.md rot-check (`make check-agents`, wired into verify) and the
  doc-sync rule enforced by the prepare-commit-msg hook; verify now runs nine gates
  (epic 03).
- Epic 02 merged: `make verify` runs eight gates (typecheck, lint, format, vitest
  projects, e2e, awaiting-backend, knip, contrast); lefthook pre-commit; CI is local
  until a remote exists (epic 02, 988f68c..36273ef).
- Audit fix: epic 01 acceptance path corrected to the repo root shell (epic 02,
  36273ef).

### 2026-12-05

- Epic 02: make facade and verify orchestrator; Biome lints and formats on TS 7 with
  boundary enforcement deferred to ADR-0010; test tiers reduced to colocated unit,
  adapter integration and tests/e2e (epic 02, b1b27b9..6f7b6ed).
- Testing policy: tests ship with code, honest coverage only, no coverage theater
  (1f8dd29).
- Desktop shell moved from apps/desktop to the repo root src/ (ADR-0009) (b6aab00).
- Workflow rule: the Makefile and .scripts/ are the action surface (7b63d0a).
- Epic 01: pnpm monorepo, strict TS with project references, Electron window with the
  placeholder view (22bafb1).
