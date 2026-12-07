# Epic 22 — App settings

**Phase**: F product
**Depends on**: 15, 16, 20
**Delivers**: the settings surface of the accepted mock: a sidebar of five sections —
General, Appearance, Approvals, Listener and MCP, Extensions — each backed by state the app
keeps across restarts, plus footer chips that show the listener and MCP state.

## Tasks

- [x] ADR: where app preferences live, which process applies each one, and how a change
      reaches a running app without a restart
- [x] settings frame: Settings shows the mock's section sidebar; the route carries the
      section, so the tray's Settings entry and `⌘,` land on a section
- [ ] General: keep running with every window closed, open at login, and the surface the
      window opens on
- [x] Appearance: dark, light or high contrast, applied to every surface at once and kept
      across restarts
- [x] Approvals: show or hide the in-window prompt, and the expiry of a waiting request,
      which the approval gate reads
- [ ] Listener and MCP: the port, where a change restarts the listener, and the MCP address
      with a copy action
- [ ] Extensions: each extension with its state and a Configure action into its settings
      form; revoking sits in a danger zone
- [ ] system status: a channel reports the listener's and the MCP mount's state, with an
      event on change; the footer's system side shows them as chips
- [ ] MCP parity: every new driving port is exposed over MCP or allowlisted with a reason
- [ ] tests: unit for each section and the status chips; e2e that a changed theme and a
      changed port survive a restart
- [ ] docs: `docs/ui-shell.md` settings section, the glossary for any new noun, and the
      changelog

## Acceptance

- Each of the five sections matches the mock, in all three themes.
- A preference changed in settings holds after the app restarts.
- Changing the port moves the listener and the MCP address without restarting the app.
- The footer shows whether the listener and MCP are up, and changes when they do.
- `make verify` green.
