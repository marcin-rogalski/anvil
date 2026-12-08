# 15. A view's layout state lives in the renderer, keyed by the view

- Date: 2026-12-08
- Status: Accepted

## Context

Epic 23 gives the flow designer two side columns that resize, and an inspector that
closes. The owner wants their widths and the inspector's open state kept across restarts,
one setting for every flow. Other views will want the same for their own columns.

Two stores exist. App preferences (ADR-0014) live in the core: each save is a gated
operation and records an `app.preferences.changed` fact, and the schema names every field.
Extension options live in the `settings` table, and saving them goes through the approval
gate because an agent may propose them. The shell already keeps one piece of window state
outside both: the last open surface, in the renderer's `localStorage`.

## Decision

A view's layout state lives in the renderer's `localStorage`, under a key that starts with
the view's id: `anvil.layout.<viewId>`. One `@anvil/ui` hook reads and writes it: it parses
what it reads, falls back to the view's defaults when the value is missing or malformed,
and keeps working, unsaved, when the store is blocked.

Layout state is how one window is arranged: column widths, which panels are open, which
groups are folded. It is never part of a flow, a fact or a preference an agent can see.

## Consequences

- A resize writes nothing to the log and asks no approval, so dragging a column stays a
  local gesture.
- The core and its schemas do not know the designer's columns, so the invariant holds:
  nothing in the engine knows the designer exists.
- An agent on MCP cannot read or change a layout. That is intended: there is no window
  for it to arrange.
- Layout does not travel with an export of the database, and clearing the renderer's
  storage resets every view to its defaults.
- The view id in the key keeps two extensions from overwriting each other's state.

## Alternatives considered

The axes: the engine stays unaware of views, no log entry or approval for a gesture,
survives a restart, effort, and one place for every view.

| Option                                | Engine unaware | No log or approval | Restart | Effort | One place |
| ------------------------------------- | -------------- | ------------------ | ------- | ------ | --------- |
| Renderer `localStorage` per view      | yes            | yes                | yes     | low    | yes       |
| A field in the app preferences        | no             | no                 | yes     | medium | yes       |
| The extension's options in `settings` | yes            | no                 | yes     | medium | no        |
| Memory only                           | yes            | yes                | no      | none   | yes       |

- **App preferences** lost because the core would name a view's columns, and every drag
  would record a fact and pass the approval gate.
- **Extension options** lost because they are an agent-proposable setting behind the
  approval gate; a column width is not a setting anyone approves.
- **Memory only** lost because the owner asked for the layout to survive a restart.
