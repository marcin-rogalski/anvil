# UI shell and views

Anvil ships the shell; extensions contribute the screens. The human surface follows the same
contract as every other surface: registered contributions rendered by the core, calling the
same usecases (over IPC) that MCP exposes.

## The shell contract

The app window frame is fixed by the shell, not by extensions:

```
┌────────────────────────────────────────────────────────────┐
│ ● ● ●  Anvil  Chat        [approvals] [inspector]  header  │
├──────────┬─────────────────────────────┬───────────────────┤
│ sidebar  │   ( Chat │ Flows │ ⚙ )      │ inspector drawer  │
│ (surface │      content (surface)      │ (off by default:  │
│ optional)│                             │ log, approvals,   │
│          │  ┌─────────────────────┐    │ flows, registry)  │
│          │  │ approval prompt     │    │                   │
│          │  └─────────────────────┘    │                   │
├──────────┴─────────────────────────────┴───────────────────┤
│ footer: surface chips left, system chips right             │
└────────────────────────────────────────────────────────────┘
```

- **Header** — the window's title bar. On macOS the window opens with the `hiddenInset`
  title bar, so the traffic lights sit over the header; the header drags the window, its
  controls do not.
- **Surface tabs** — one segmented pill floating over the top of the content, centred, one
  tab per view an
  approved extension's manifest contributes, ordered by the contribution's `order` until a
  human reorders them. A tab drags to a new place, and `⌥⇧←`/`⌥⇧→` move the selected one;
  the order lives in the shell's layout state (ADR-0015), and a surface it has never seen
  goes last. The strip scrolls when the tabs overflow. `⌘1`–`⌘9` select a tab by its shown
  position. A padded view starts below the pill; a canvas surface runs under it, and its
  floating panels start below it (`--anvil-floating-top`).
- **Settings gear** — the pill's last segment, pinned while the strip scrolls; it and `⌘,`
  open the shell-provided settings surface on General. Its sidebar lists the app's sections —
  General, Appearance, Listener and MCP, Extensions — then, past a divider, the sections
  approved extensions contribute, in the order their authors set. The route carries the
  section (`#settings/<section>`); the bare `#settings`, which the tray opens, lands on
  General. Extensions lists each extension (below). Where app preferences live:
  ADR-0014. The renderer reads them before its first paint and follows each
  `app.preferences.changed` fact, so a change saved anywhere applies at once; Appearance
  sets the theme on every surface, extensions' included — Follow system, Dark, Light or
  High contrast, with Follow system resolving dark or light from the OS and following OS
  changes. General holds four rows. Keep
  running with every window closed (`keepRunningWithWindowsClosed`, default on) is read by
  the main process when the last window closes: on, the core stays resident behind the tray;
  off, the app quits. Open at login (`openAtLogin`, default off) is not stored by the core: it
  is the operating system's login item, read and written through `LoginItemStorePort`, and
  saving it fails with a message on a platform without one. A start the login item caused
  opens no window: Anvil waits in the menu bar and the tray opens it (macOS reports the
  cause; on Windows the login entry carries `--opened-at-login`). Start minimized
  (`startMinimized`, default off) makes every start quiet the same way, until the tray
  opens a window. Open on (`openOnSurfaceId`)
  names the surface the window opens on; "The last surface" (null) opens the surface the
  window last showed, which the renderer keeps in its own `localStorage` and is not a
  preference. The opening surface is fixed at the first render: the stored surface if
  it is listed, else the last one shown, else the first. A later change in Settings does not
  move the surface under the user.

  Listener and MCP is one group. Port (`listenerPort`, default 43117) saves on Enter or
  when the field loses focus, never per keystroke; anything but a whole number from 1 to
  65535 shows an inline error and is not saved. A saved port moves the listener at once,
  without a restart: the core binds the new port first and closes the old one only when
  that succeeds, so webhooks and MCP clients keep their door if the new port is busy. Then
  the section says "Port N is in use. The listener stays on M." (or "...The listener is
  stopped." when nothing is bound), and the stored port stays as asked, so the next start
  tries it again; committing that same port while the listener is not on it saves again,
  so a freed port can be retried without a restart. While `ANVIL_WEBHOOK_PORT` is set it wins: the field is disabled and says
  so. MCP address shows `http://127.0.0.1:<port>/mcp` read-only ("Not listening" when
  stopped) with a copy button that answers "Copied". Both the section and the footer chip
  read the system status: the `system.status` channel answers it, and `system.statusChanged`
  pushes each change to the window. The status is the live listener's, not a fact, and it
  is not a usecase: it belongs to the window alone.
  Extensions is a list. Each extension has one expandable row: its id as the title, a status
  tag and the controls that fit the status at the right — pending, Approve; approved, an
  on/off switch and Revoke; invalid, nothing — and a description collapsed until the row is
  opened: "Version V. First party." or "Version V. Dropped in." (the listing's
  `isFirstParty`, true when the extension's folder is under a first-party root), plus the
  invalid reason. The switch turns the extension on or off without touching its approval:
  off unloads it — capabilities leave the registry and its surfaces leave the strip — on
  loads it again. Revoke takes the approval away; it is asked for again on the next start (a
  first-party extension is approved again on its own). Flows are not listed here; they live
  in the flow designer. The section reads the list when it opens, so a folder dropped in
  meanwhile appears the next time the section opens.
- **Sidebar** — the active view's `sidebar` component. A view without one renders no gutter:
  the content takes the full width.
- **Content** — the active view's React component, in the raised work surface. Switching
  tabs swaps the sidebar and the content together.
- **Footer** — status chips, not navigation: the active view's `footer` on the left, the
  system's chips on the right: how many approvals wait, then the listener's. The listener
  chips appear once the system status has loaded: "Listening on :N" (the port in mono) and
  "MCP ready", both success, while the listener is on the port that was asked for; "Port N
  is in use; listening on M" (attention) replaces both while it stays on the old port;
  "Listener stopped: port N is in use" (danger, with an alert icon) when no port could be
  bound.
- **Inspector drawer** — off by default; the header's Inspector button and `⌥⌘I` toggle it.
  It swipes in from the right edge and out again on close, and stands a little past the
  content on its top, right and bottom, framed on every side on its sheet shadow, with the
  footer still showing below it; a press anywhere outside it folds it, except in the header,
  where only the Inspector button does, and on a dialog or its backdrop; lists the views whose contribution says
  `region: inspector`, each tab drawing the icon the view declares, and ends with the shell's
  read-only extension registry; while it is open the content, the surface tabs, the sidebar
  and the footer blur and dim behind it, while the header stays sharp, the blur easing in and out with the swipe, and reduced
  motion gets both without the move; it resizes by dragging its inner edge,
  stopping short of the full frame and never narrower than its 440px floor, so no view
  scrolls sideways inside it; the keyboard steps it in 32px. Its tabs take one Tab stop: arrows, Home and End move between them,
  and the panel below is named by the tab it shows. The app menu moves DevTools to `⌥⌘J`,
  because Electron's default menu claims `⌥⌘I`.
- **Approval prompt** — while an approval is pending, the header shows a shield with its
  count and a Notice floats over any surface: Later puts that request off, Review the request
  opens a dialog that approves or rejects it through `approvals.decide`. The prompt stands
  clear of the inspector and hides while the inspector is widened. A request to change the
  app's preferences lists a "Changes" entry in the dialog (`preferenceChanges`, worded by the
  sdk's `describeAppPreferenceChanges`), so a human sees what they approve. Its queue and
  history stay in the inspector's Approvals view.

**Implemented** (epics 14, 20 and 21): the frame, the tabs built from contributions, the
settings surface, the sidebar and footer slots, the inspector drawer, the approval prompt and
the IPC data path all ship. Clicking the Settings tab again leaves settings, so a frame
without workspace surfaces is not trapped in them. `tests/e2e/frame-walk.spec.ts` walks the
frame, including the settings swap and the empty frame such a shell lands on;
`tests/e2e/strip-overflow.spec.ts` scrolls an overflowing strip past a pinned gear and checks
that a surface without a sidebar leaves no gutter;
`tests/e2e/surface-order.spec.ts` drags a tab and finds it in place after a restart; and
`tests/e2e/approvals.spec.ts` covers the prompt.
A view is two artifacts — the manifest contribution, the declarative half discovery and the
tab strip read, and the `defineView` component the renderer bundles from the extension's `./view`
export. The author contract in full: [View API](#view-api) below. A view's data access goes
through the IPC surface → the same usecases MCP exposes; there is no back door into the log
or the registry, and `.scripts/check-renderer-boundary.mjs` fails a renderer bundle that
imports core internals.

## View API — the extension-author contract

The manifest declares; the module renders. Each half is validated on its own, and a
contribution whose id has no bundled component renders an ErrorState, never a crash. The
manifest is the only source of a view's label and placement: `title`, `order`, `icon`,
`region` lives there, and the module carries the same `id` and its components
(ADR-0013).

The manifest contribution — what the tab strip and the drawer are built from:

```json
{
  "contributions": {
    "views": [
      {
        "id": "log.explorer.facts",
        "title": "Log explorer",
        "order": 1,
        "icon": "log",
        "region": "inspector"
      }
    ]
  }
}
```

The component — `defineView` from `@anvil/sdk`, exported from the package's `./view` entry:

```tsx
export const logExplorerView = defineView({
  id: 'log.explorer.facts', // pairs the component with the manifest contribution of this id
  component: LogExplorerView,
  // optional: `sidebar` fills the sidebar slot while the tab is active,
  // `footer` puts status chips in the shell's footer
});
```

- **Region.** In the manifest, `region: 'workspace'` (the default) makes the view a tab;
  `region: 'inspector'` parks it in the inspector drawer. Engine views (log, approvals) are inspector views; the flow designer, where flows are written, is a workspace tab (ADR-0016).
- **Icon.** `icon` names a system icon from `VIEW_ICON_NAMES` in `@anvil/sdk`; the shell draws
  it, so every theme stays consistent. A manifest still carrying the retired `menuIcon` key
  parses, and the key is dropped (ADR-0012).

- **First-party only for now.** The renderer registry
  (`src/renderer/src/shell/viewRegistry.ts`) bundles view components from the repository's
  extensions at build time. An external extension's view renders an ErrorState until the
  runtime loader exists — the module itself still loads and its capabilities work; only the
  screen is missing (epic 14 deviations).
- **Boundary.** View code (bundled into the renderer) may import `@anvil/sdk`,
  `@anvil/sdk/react`, `@anvil/ui` and the view-layer libraries the extension declares
  itself (`@xyflow/react` for the flow designer); the extension's module (`index.js`)
  stays `@anvil/sdk`-only.

### Reading data

A view reads through the IPC client, never through core. `useFacts` (from
`@anvil/sdk/react`) wraps query, keyset paging and the live `facts.appended` subscription:

```tsx
const { facts, hasMore, loading, error, loadMore, retry } = useFacts({ types: ['flow.*'] });
```

Pushed facts append at the tail only while the view sits at the tail, and only when the log
itself would have returned them — the hook mirrors the server-side filter semantics. A fact
pushed while a page is in flight is kept and appended if that page turns out to be the last.
A view that folds the whole log calls `loadMore` until `hasMore`
is false; otherwise it stops seeing new facts after the first page. Other
channels (`flows.list`, `extensions.*`) go through `getIpcClient()` from `@anvil/sdk`, which
re-validates every response against the channel contract.

A view whose data a flow sends reads its **view feed** (ADR-0017). A capability of the same
extension calls `ctx.feedViews({ key, data })`; the view reads the latest value for the key,
parsed with its own schema:

```tsx
const sessions = useViewFeed('anvil.chat-ui', 'sessions', sessionsSchema);
```

The value is `undefined` until a feed arrives, and a view sees only feeds sent while it is
open. A view that needs data on open records a fact of its own, and a flow answers it.

## Dynamic settings: schema → form

Extensions declare options as a zod schema (see `docs/capabilities.md`); the shell's
settings surface renders them automatically:

- One **schema→form renderer** in `packages/ui` (`SchemaForm`, state in the `useSchemaForm`
  hook) walks the zod schema via `z.toJSONSchema()` and emits design-system form controls:
  strings, numbers, integers, booleans, enums/selects, nested object groups, arrays of
  scalars, `z.url()` and `z.iso.date()` inputs. Labels come from the key (prettified),
  descriptions from `.describe()`; zod issues render as field errors; a secret field is a
  masked input holding a keychain reference, never the value itself (resolution arrives with
  settings storage).
- **Server validation is authoritative.** A zod schema does not cross the IPC bridge, so
  `extensions.settings.get` returns the schema serialised and the form renders it in its
  `jsonSchema` mode. The save usecase validates; its rejection reason
  (`notLoaded`, `noSettingsSchema`, `invalidSettings`) is the only error the form shows.
  Field-level client errors are deferred (epic 14 deviations).
- The form is the body of an extension's contributed settings section when the extension
  ships no settings component of its own. The app-level sections, the listener port among
  them, are the shell's own and read app preferences (ADR-0014).
- A **settings section** contributed through the manifest's `contributions.settings` appears
  in the sidebar of an approved extension, ordered by the contribution's `order`. The shell
  renders the bundled settings component when the renderer bundles one, and the same
  schema→form on the extension's schema when it ships none.
- The _same renderer_ powers node-parameter forms in the flow designer — one mechanism,
  two consumers, zero per-extension UI code for configuration.
- Settings are stored per extension instance; values are validated against the schema on
  every read, so a stale or hand-edited store fails loudly instead of misbehaving.
- Overrides that change _behavior per target_ (e.g. a provider profile's capabilities for a
  specific model) are settings data too — the per-model toggling that Monday could only
  express as string matching becomes a form field.

### The `ui:` hint convention

A hint is a contract for extension authors: presentation only, never validation. Attach it
to any field with zod's `.meta()`:

```ts
z.string()
  .meta({ ui: { widget: 'secret', width: 'half' } })
  .describe('Stored as a keychain reference, never inline');
```

| Hint     | Values               | Effect                                                        |
| -------- | -------------------- | ------------------------------------------------------------- |
| `widget` | `textarea`, `secret` | Renders a multi-line field, or a masked input for a reference |
| `order`  | number               | Sorts the field within its group (lower first)                |
| `width`  | `half`, `full`       | Half-width column in the form grid, or the full row           |

Every supported type already renders a sensible control without hints, so hints are
optional; a schema with none of them is a complete form.

## The design system

`packages/ui` is the only visual surface; the shell and every view import it as `@anvil/ui`.

**Tokens in three layers**, entry `tokens.css` (three `@import`s):

| Layer      | File                    | Holds                                                       |
| ---------- | ----------------------- | ----------------------------------------------------------- |
| primitives | `tokens/primitives.css` | The raw palette only — colour scales, nothing else          |
| semantic   | `tokens/semantic.css`   | Color roles per mode, scales and frame measures             |
| component  | `tokens/component.css`  | Bindings: control frames, focus ring, hover/selected states |

Spacing, typography and radii scales live in the semantic layer: they are design roles, not
palette values, and aliasing them 1:1 from primitives would be ceremony. Only
`semantic.css` may name primitives; components, screens and app CSS consume semantic roles
only — `.scripts/check-token-boundary.mjs`, wired into `make lint`, fails any file that
names a primitive or an undeclared token.

**Modes.** `ThemeProvider` sets `data-theme` on the document element. Dark is the `:root`
default (`:root, [data-theme="dark"]`), so the first paint is dark with no flash before
React mounts; `[data-theme="light"]` and `[data-theme="high-contrast"]` override. The design
system knows only the three concrete modes: the stored theme may also be `system`, which the
renderer resolves against `prefers-color-scheme` (`useEffectiveTheme`) and re-resolves when
the OS changes.
High-contrast is real, not nominal: pure black and white (the one deliberate exception to
the no-pure-black rule), 2px borders, a 3px focus ring, taller controls and a yellow focus
colour — checked by the contrast gate like every other mode.

**Components**, each in its own folder with jsdom tests covering the states a design system
is judged by: Button (primary/secondary/ghost/danger; disabled and loading; a compact `sm`
size), Input, Textarea, Select, NumberField, Toggle, Tag (a tone is the badge use; the
`attention` tone marks only a pending decision), Card, List/ListGroup/ListItem (one row for
every list: a title, a meta line, leading and trailing marks, and actions that show on hover,
focus or selection; a selectable row is a button named by its title), Table, Tabs (one Tab
stop, arrow keys between tabs, and given a `panelId` it links each tab to that panel), Dialog (a
side-placed Dialog is the sheet), Tooltip, Spinner, ProgressBar, Skeleton, EmptyState,
ErrorState, and the shared Field frame that binds label, description and announced error to
a control.

The frame's parts are components too, so an extension's surface and the shell draw from one
set: Icon (a fixed set of named system icons), IconButton (named by `aria-label`, with an
optional shortcut, pressed state and count Badge), SurfaceTabs (the segmented pill with the
Settings gear as its last segment), SidebarSection/SidebarItem, SurfaceHeader, StatusChip
(a footer chip: a dot or an icon and words, never a control), Message/MessageEvent,
MarkdownText (a reply's markdown as a document — lists, headings, quotes, fenced code,
emphasis and http(s)/mailto links, never raw HTML), Notice (a polite, non-blocking prompt),
Drawer (a titled panel that closes on Escape and can widen), SettingsPage/SettingsGroup/SettingsRow
and ChoiceGroup.

A surface that is a canvas draws three more. CanvasSurface fills the content edge to edge.
FloatingPanel is the one panel for either edge of it, start or end: a title or tabs, header
actions, a body that scrolls, an optional inner edge that resizes it, and an optional
collapse that shrinks it to its icon button in the same corner, folding into that corner
first unless reduced motion is asked for; focus moves to whichever button replaces the one
pressed. ScrollArea is the one scroll
body; the panels, the drawer, the shell's view and sidebar, and the chat's stream draw
through it. The chat and the flow designer are built from these, the same as a third
party's extension would be.

**Scrollbars.** Every scroll area draws a thin scrollbar with no track, and its thumb shows
only while the pointer is over the area or focus is inside it; high contrast always shows
it. The rule sits in `component.css` at zero specificity, so a component's own scrollbar
rule wins. It matters where macOS is set to always show scrollbars: Chromium then draws
classic ones that take layout width. ScrollArea also keeps a stable gutter and contains
overscroll, so a body never shifts when its scrollbar appears.

**Contrast gate.** `.scripts/check-contrast.mjs` checks every semantic pair components put
text or meaning on — text and muted text on window, panel, field, chrome, raised and
selected surfaces, tab labels on the segmented pill, labels on accent and attention, danger
and success text at 4.5:1; field borders, the selected tab's edge, the focus ring and status
dots at 3:1 (WCAG 2.2 AA) — in all three modes. All semantic colour roles are opaque hex so every pair is
computable; translucent fills are not used yet.

**Gallery.** `#gallery` renders every component in every state plus three sample schemas as
live forms, with a light/dark/high-contrast switcher — the visual-assessment surface. The
default route keeps the scaffold and links to it.

Calm by default: few notifications, few badges; the log explorer and waterfall carry the
"what is happening" burden instead of popups. The one exception is the gate: a pending
approval raises the tray state and the in-window prompt, and a `critical` one also fires a
system notification (`docs/mcp.md`).

## Views — shipped, shell-provided, planned

| View            | Status                                                                                                | Role                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `log-explorer`  | shipped — `extensions/log-explorer`; inspector                                                        | fact browser: filters, from/to, paging; trace waterfall renderer                                                                                                                                                                                                                                                                                                                                                                                 |
| `approvals`     | shipped — `extensions/approvals`; inspector                                                           | pending-approval queue: subject, origin, age, expiry; structured diff for flow proposals; approve / reject. The shell's approval prompt decides the same queue from any surface                                                                                                                                                                                                                                                                  |
| `extensions`    | shell-provided: the settings surface, and the inspector's read-only registry                          | approve/revoke, on/off switch                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `settings`      | shell-provided surface with the app's sections and the ones extensions contribute (epic 22, ADR-0014) | app-level and contributed settings                                                                                                                                                                                                                                                                                                                                                                                                               |
| `flow-designer` | shipped — `extensions/flow-designer`; workspace tab                                                   | the canvas: React Flow (xyflow) editor over flow documents, as the background; the flows list floating over its left edge, re-read on every flow fact, each row's pencil editing the flow's name and description in a modal; a floating panel on the right carrying the toolbox and the inspector, one tab each; typed-edge validation; schema-driven node and binding forms; proposal review; run and waterfall (see "The flow designer" below) |
| `chat-ui`       | shipped — `extensions/chat-ui`; workspace tab                                                         | the chat: a conversation under floating sessions and context panels, drawn from what flows feed its show capabilities; it records what the person does as `chat-ui.*` facts and knows no other extension (see "The chat" below)                                                                                                                                                                                                                  |
| `schedules`     | planned                                                                                               | manage cron/once triggers and their flows                                                                                                                                                                                                                                                                                                                                                                                                        |

The designer is deliberately _not_ special: it is a view over the same flow data the engine,
MCP, and shipped flows use. Canvas edits and MCP-authored edits produce the same revisions
through the same `FlowStorePort`.

### The flow designer

The design canvas is the reference: `make canvas` draws the flow designer page, and the
extension's view is built from the same components (epic 23).

- **Frame.** The canvas fills the workspace tab and is the background. The flows list, the
  panel and the drawer are floating panels 12px in from its edges, so the canvas
  shows around them as it pans. Fit view keeps the graph clear of the list. Nothing sits
  above the canvas: the flow's name is its row in the list, and its trigger is the start card.
- **Toolbar.** Run now and Save sit in a bar at the bottom right, under the panel, as wide as
  its buttons and lifted as high as the panel. Over the canvas' top edge stack the proposed notice with Review proposal, a
  refused link's reason, a save or run error, and the run's status with View trace.
- **Empty, loading and error states.** No flow selected, the spinner and a load error stand
  in the middle of the canvas, as the chat's empty line does in the middle of its stream.
- **Arrange.** Two buttons under the zoom controls lay the flow out again, left to right or
  top to bottom, forget every hand-placed card, and fit the view. The direction lives in the
  view's layout state; cards keep their dots on the sides in either direction.
- **Flows list.** New flow, Refresh, search and a status filter over the shared list rows,
  each with the flow's status, id and trigger on its meta line. A row's
  pencil opens the details modal for the name and description; a proposed flow's details
  are read-only until a human activates it.
- **Panel.** Toolbox and Inspector, one tab each. It resizes by its inner edge, by pointer
  or arrow keys, and collapses to its button in the same corner, which opens it again. Its
  width and open state live in the view's layout state (ADR-0015).
- **Cards and links.** Start, step and end cards. The start is the trigger: its edges are
  derived, to every step with no inputs, and are never stored, so its dot takes no pointer. A
  card dragged by hand keeps its spot through a save, until an arrange or another flow. A step with no named output
  draws as the end card. A card with more than one field a side folds them into one dot; every
  flow opens folded, and unfolding is not saved. Links are drawn and moved by pointer, each
  landing runs the typed-edge check, and a refused one shows its reason. A selected link goes
  with Delete or Backspace.
- **Toolbox.** Items are node cards that drag onto the canvas by pointer, creating the node
  with default params; native drag and drop is not used.
- **Inspector.** A selected step shows its parameter form, binding and provides/consumes;
  the start shows the trigger editor; nothing selected shows an empty state.
- **Drawer.** The proposed-revision review and the run's trace open in the shell's drawer
  over the canvas' right edge, without a backdrop; Escape closes it.

Revision history is hidden in this layout; it returns in a later epic.

### The chat

The design canvas's Chat page and the `chat-ui` view draw the same components (epic 24).

- **The port.** The chat UI owns it. `chat-ui.showSessions`, `chat-ui.showConversation`,
  `chat-ui.showReply` (a stream id for an exchange), `chat-ui.showContext` and
  `chat-ui.showModels` feed the open views (ADR-0017). The view records `chat-ui.opened`,
  `promptSubmitted`, `promptQueued`, `stopRequested`, `sessionSelected`, `pinToggled`,
  `renameRequested`, `archiveRequested`, `retryRequested`, `compactRequested`,
  `queuedPromptRemoved` and `modelSelected`. Flows wire these to whatever extensions hold
  the data; the UI names none of them.
- **Opening.** A view holds nothing until fed. It records `chat-ui.opened`, and a flow
  answers with the show capabilities.
- **Flows.** The shipped `chat.*` flows answer the port: opening lists the sessions; picking
  one feeds the conversation and the context panel; a prompt runs the turn, re-feeds the
  session list and re-feeds the completed exchange; Stop, pin and compaction each re-feed
  what changed, Retry replays a failed turn as a new exchange, and a prompt sent while the
  session works queues above the composer and the queue drains in order as turns end
  (`docs/chat-extensions.md`).
- **Selection.** The view follows the session the conversation feed names until the person
  picks one. A picked session shows once a feed for it arrives. New session clears the
  stream, and the next prompt carries no session id.
- **Sessions.** Pinned first, then by local day, newest first, in the shared list rows; the
  pin, the rename and the archive show on hover and focus, and the rename edits the title
  in the row. Search filters titles in the view.
- **Context.** The context panel collapses to its button in the same corner. The stream and
  the composer clear a whole panel on both sides, so collapsing it never moves them. Below
  1064px of surface the end side clears only the button, and the open panel floats over the
  top of the stream, so the composer keeps its width at the smallest window.
- **Stream.** An exchange with no reply is working. Its live text comes from the stream the
  reply feed names, until a conversation feed carries the finished reply. Every finished
  turn links to its waterfall: the trace drawer floats over the conversation and lists the
  turn's facts, however the reply ended.
- **Composer.** Enter sends and Shift+Enter breaks the line. While a session works and the
  box is empty, Send becomes Stop. Attach and the model picker draw only when wired. Each
  session keeps its own draft: switching sessions swaps the unsent text, and sending clears
  the draft of the session it was typed in.

## Windows and residency

Windows are clients of the core: the engine, log, and listeners live in the main process and
keep running when windows close. The tray carries the app once every window is gone: its icon
shows idle, a running flow, or a waiting approval, and its menu opens the window, reaches
settings, and quits. Reopening reattaches to the core that never stopped. Turning off "Keep
running with every window closed" in Settings makes closing the last window quit the app. Multi-window is not
a v1 goal, but nothing in the shell contract forbids it — views are contributed entries, and
state lives in the core, not in a webview's `localStorage` (Monday's A7 lesson).

## Where the app keeps its data

Everything the core persists sits under the per-user application directory — on macOS
`~/Library/Application Support/Anvil/` — and first run creates it idempotently: migrations run
once against the `schema_migrations` marker, the extensions folder appears if missing, and the
optional config files appear only once written.

| Path                    | What it holds                                                                     |
| ----------------------- | --------------------------------------------------------------------------------- |
| `anvil.db`              | the fact log and every table: flows, approvals, settings, checkpoints             |
| `extensions/`           | the user's extension folder; dropped-in extensions wait here for a human approval |
| `approval-config.json`  | the operation class map; the expiry is set in Settings → Approvals                |
| `interrupt-policy.json` | the interrupt policy; missing or invalid interrupts nothing                       |

Shipped extensions live inside the app bundle, not here. Every path takes an environment
override for tests (`ANVIL_DB_PATH`, `ANVIL_EXTERNAL_EXTENSIONS`, and the rest in
`src/main/index.ts`). A redirected `ANVIL_DB_PATH` also moves Electron's own storage to a
`user-data/` folder beside the database, so a test never shares the renderer's storage, such
as the last surface shown, with the user's app. The e2e run sets `ANVIL_OFFSCREEN_WINDOWS`,
so each window opens off every display without taking the focus; set it to `0` to watch.
