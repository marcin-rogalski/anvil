# UI shell and views

Anvil ships the shell; extensions contribute the screens. The human surface follows the same
contract as every other surface: registered contributions rendered by the core, calling the
same usecases (over IPC) that MCP exposes.

## The shell contract

The app window layout is fixed by the shell, not by extensions:

```
┌────────┬──────────────────────────────────────────┐
│        │                                          │
│  left  │            view content                  │
│  menu  │        (registered React view)           │
│        │                                          │
│        ├──────────────────────────────────────────┤
│        │  footer (view-defined, optional)         │
├────────┼──────────────────────────────────────────┤
│ ⚙      │                                          │
│ settings│                                         │
└────────┴──────────────────────────────────────────┘
```

- **Left menu** — one entry per registered view; ordering declared by the view's manifest.
- **Settings button** — bottom of the menu; opens the settings surface for the active
  extension or the app (below).
- **View content** — the selected view's React component, rendered in the main region.
- **Footer** — views may define footer content (status lines, contextual actions); absent
  footer, the region collapses.

Views are React components contributed through the extension manifest
(`views: [chatView]`), registered at load, hot-reloadable in dev under the same approval
gate as capabilities. A view's data access goes through the IPC surface → the same usecases
MCP exposes; there is no back door into the log or the registry.

## Dynamic settings: schema → form

Extensions declare options as a zod schema (see `docs/capabilities.md`); the core renders
their settings UI automatically:

- One **schema→form renderer** in `packages/ui` walks the zod schema (via JSON Schema) and
  emits design-system form controls: strings, numbers, booleans, enums/selects, nested
  groups, URLs, secrets (keychain-referenced, never inline).
- The _same renderer_ powers node-parameter forms in the flow designer — one mechanism, two
  consumers, zero per-extension UI code for configuration.
- Settings are stored per extension instance; values are validated against the schema on
  every read, so a stale or hand-edited store fails loudly instead of misbehaving.
- Overrides that change _behavior per target_ (e.g. a provider profile's capabilities for a
  specific model) are settings data too — the per-model toggling that Monday could only
  express as string matching becomes a form field.

## The design system

- **Tokens in three layers** — primitives → semantic → component — with screens using only
  semantic tokens (Monday's methodology, transplanted).
- **WCAG contrast gate** — every color pair checked in light, dark, and high-contrast modes
  by script in CI (Monday's `check:contrast`, kept).
- Calm by default: few notifications, few badges; the log explorer and waterfall carry the
  "what is happening" burden instead of popups.

## First-party views (extensions, like any other)

| View            | Role                                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------- |
| `chat`          | conversation surface; emits `chat.prompt`, attaches to reply streams                                                  |
| `log-explorer`  | fact browser: filters, from/to, paging; trace waterfall renderer                                                      |
| `flow-designer` | the canvas: React Flow (xyflow) editor over flow documents; typed-edge validation; node forms from capability schemas |
| `schedules`     | manage cron/once triggers and their flows                                                                             |
| `extensions`    | approve/pin, enable/disable, configure                                                                                |
| `settings`      | app-level settings                                                                                                    |

The designer is deliberately _not_ special: it is a view over the same flow data the engine,
MCP, and shipped flows use. Canvas edits and MCP-authored edits produce the same revisions
through the same `FlowStorePort`.

## Windows and residency

Windows are clients of the core: the engine, log, and listeners live in the main process and
keep running when windows close (the app persists in the tray/menu bar, per Monday's
arrangement). Multi-window is not a v1 goal, but nothing in the shell contract forbids it —
views are registered contributions, and state lives in the core, not in a webview's
`localStorage` (Monday's A7 lesson).
