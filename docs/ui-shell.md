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

- One **schema→form renderer** in `packages/ui` (`SchemaForm`, state in the `useSchemaForm`
  hook) walks the zod schema via `z.toJSONSchema()` and emits design-system form controls:
  strings, numbers, integers, booleans, enums/selects, nested object groups, arrays of
  scalars, `z.url()` and `z.iso.date()` inputs. Labels come from the key (prettified),
  descriptions from `.describe()`; zod issues render as field errors; a secret field is a
  masked input holding a keychain reference, never the value itself (resolution arrives with
  settings storage).
- The _same renderer_ powers node-parameter forms in the flow designer — one mechanism, two
  consumers, zero per-extension UI code for configuration.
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
| semantic   | `tokens/semantic.css`   | Color roles per mode, plus the mode-independent scales      |
| component  | `tokens/component.css`  | Bindings: control frames, focus ring, hover/selected states |

Spacing, typography and radii scales live in the semantic layer: they are design roles, not
palette values, and aliasing them 1:1 from primitives would be ceremony. Only
`semantic.css` may name primitives; components, screens and app CSS consume semantic roles
only — `.scripts/check-token-boundary.mjs`, wired into `make lint`, fails any file that
names a primitive or an undeclared token.

**Modes.** `ThemeProvider` sets `data-theme` on the document element. Dark is the `:root`
default (`:root, [data-theme="dark"]`), so the first paint is dark with no flash before
React mounts; `[data-theme="light"]` and `[data-theme="high-contrast"]` override.
High-contrast is real, not nominal: pure black and white (the one deliberate exception to
the no-pure-black rule), 2px borders, a 3px focus ring, taller controls and a yellow focus
colour — checked by the contrast gate like every other mode.

**Components**, each in its own folder with jsdom tests covering the states a design system
is judged by: Button (primary/secondary/ghost/danger; disabled and loading), Input,
Textarea, Select, NumberField, Toggle, Tag (a tone is the badge use), Card, List/ListItem,
Table, Tabs, Dialog (a side-placed Dialog is the sheet), Tooltip, Spinner, ProgressBar,
EmptyState, ErrorState, and the shared Field frame that binds label, description and
announced error to a control.

**Contrast gate.** `.scripts/check-contrast.mjs` checks every semantic pair components put
text or meaning on — text and muted text on window/panel/field, labels on accent, danger
and success text at 4.5:1; field borders, the focus ring and accent identity at 3:1 (WCAG
2.2 AA) — in all three modes. All semantic colour roles are opaque hex so every pair is
computable; translucent fills are not used yet.

**Gallery.** `#gallery` renders every component in every state plus three sample schemas as
live forms, with a light/dark/high-contrast switcher — the visual-assessment surface. The
default route keeps the scaffold and links to it.

Calm by default: few notifications, few badges; the log explorer and waterfall carry the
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
