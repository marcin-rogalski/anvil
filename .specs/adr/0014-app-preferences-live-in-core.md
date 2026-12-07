# 14. App preferences live in core and announce each change as a fact

- Date: 2026-12-07
- Status: Accepted

## Context

Epic 22 adds a settings surface with five sections. Each section changes a preference that
must survive a restart and take effect at once. The preferences that exist today live in
different places:

- The theme is not stored. `:root` paints dark, and nothing sets `data-theme` in the shell.
- The listener port comes from `ANVIL_WEBHOOK_PORT`, read once at startup.
- The approval expiry sits in `approval-config.json`, next to the operation class map, and
  only someone who edits that file can change it.
- Extension options live in the `settings` table. Saving them goes through the approval
  gate, because an agent may propose them.

The new preferences are applied by different parts of the app. The renderer applies the
theme. The main process keeps the app alive when every window is closed. The core applies
the approval expiry and the port. An agent on MCP must reach the same preferences as the
window (ADR-0007).

## Decision

The core application owns app preferences.

- `AppPreferences` is a domain type with one schema. It holds `theme`, `launchSurface`,
  `keepRunningWithWindowsClosed`, `showApprovalPrompt`, `approvalExpiry` (minutes or
  never) and `listenerPort`. Each field has a default, so a missing value never fails a
  read.
- `AppPreferenceStorePort` stores them. Its SQLite adapter writes an `app_preferences`
  table in the one database (ADR-0003).
- `GetAppPreferencesUsecase` answers with every field. `SaveAppPreferencesUsecase` takes
  the fields that change, validates them and saves them. The save is the operation
  `app.preferences.save`, classed `gated`: the window saves at once and an agent proposes.
- Every save records an `app.preferences.changed` fact with the changed fields. That fact
  is the change signal. The renderer already receives facts as they are appended, and the
  main process reads them on the bus, so no new push channel is needed.

Each preference has one applier, and none of them needs a restart:

| Preference                       | Applied by                          | When                         |
| -------------------------------- | ----------------------------------- | ---------------------------- |
| theme, launch surface, prompt    | renderer                            | at boot, and on the fact     |
| keep running with windows closed | main process                        | when the last window closes  |
| approval expiry                  | the approval gate                   | on each new request          |
| listener port                    | the composition root, which rebinds | on the fact                  |
| open at login                    | the operating system                | not stored: read from the OS |

The renderer reads the preferences before its first render, so the window never flashes
the wrong theme. The approval gate already reads its expiry per request, so it only changes
where it reads from.

Two rules settle the edge cases:

- **The port.** `ANVIL_WEBHOOK_PORT` still wins when it is set, and the Listener section
  says so. If the new port cannot be bound, the listener stays on the old one. The system
  status reports that the port is busy, and the stored preference keeps the port that was
  asked for, so the next start tries it again.
- **The expiry.** It moves out of `approval-config.json`. The operation class map stays in
  that file. At the first start, a one-time migration copies an `approvalTtlMinutes` value
  from the file into the store. After that, the file's key is ignored.

## Consequences

- One read answers every preference, and the window, the tray and MCP all see the same
  answer.
- The log records who changed what and when, as it does for every other change.
- An agent cannot widen the approval expiry, or move the port, without a human approving.
- The approval config port loses its TTL method. The expiry becomes one field of the
  preferences.
- Adding a preference means one field, one default and one applier. A preference that needs
  a restart to apply does not fit this design; it needs a new ADR.

## Alternatives considered

The axes: one source of truth, ownership by the application, applying without a restart,
parity with MCP, and an audit trail.

- **Reuse the extension `settings` table under a reserved id such as `anvil.app`.** It
  saves a table, but it puts app state in a store keyed by extensions. Its schema comes from
  a loaded extension, which the app is not. It scores low on ownership.
- **A JSON file owned by the main process, with the theme in the renderer's
  `localStorage`.** It is quick to build, but it gives three owners. MCP could not reach the
  theme, and the core would learn the port only from whatever main passed in at startup. It
  scores low on one source and on parity.
- **The facts alone as the state, with the current value folded from the last
  `app.preferences.changed`.** This is the strongest loser. It already gives the audit trail
  and the signal. But the store port would look the same either way, so this choice belongs
  to the adapter, not to the application. The table wins inside the adapter because it
  holds the current value as data and needs no fold logic to keep correct, while the fact
  still records each change.
- **Restart the app to apply a change.** It is the simplest to build. The accepted mock and
  the epic's acceptance both require the port to move without a restart.
