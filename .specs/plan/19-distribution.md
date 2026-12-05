# Epic 19 — Distribution

**Phase**: E — proof
**Depends on**: 18
**Delivers**: a shippable local app: packaged `.app`/`.dmg`, tray residency (core keeps
running with windows closed), icons, local install path, and a release smoke proving the
packaged artifact behaves like dev — including the listener, extensions dir, and MCP mount
surviving packaging (Monday's B1: release builds that can't find their runtime are the
failure this epic exists to prevent).

## Tasks

- [ ] Packaging: electron-builder (or electron-vite's bundler path — decision recorded)
      producing `.app` + `.dmg`; app identity, icons (generate from a source PNG), version
      from package.json; no build-machine paths baked in (audit every absolute path —
      Monday's sidecar-path lesson applied to Electron)
- [ ] Tray residency: menu-bar item with open/settings/quit; closing windows keeps the main
      process (log, listener, scheduler, MCP) alive; reopening windows reattaches; tray icon
      states (idle / run active / pending approvals)
- [ ] Data locations: app data under `~/Library/Application Support/Anvil/` (database,
      extensions dir, settings); user extensions dir documented; first-run initialization
      (migrations, seed types, default settings) — all idempotent
- [ ] Packaged-artifact smoke (release gate): build → install to /Applications → launch →
      verify: window opens, log query works, webhook listener answers on its port, MCP HTTP
      mount lists tools, an approved extension loads, a scheduled flow fires — all against
      the **packaged** app, scripted (`.scripts/smoke-release.mjs`)
- [ ] `make install:local` + `make release` targets; release checklist in
      `.specs/workflow.md` (version bump, changelog note, smoke green, tag)
- [ ] Update posture: v1 = manual reinstall (documented); no auto-update machinery (scope
      decision recorded — adding it later is additive)
- [ ] Crash honesty: uncaught main-process errors surface as a dialog + fact (`app.crashed`
      with stack), never a silent zombie; renderer crash shows ErrorState with reload
- [ ] Docs: README status line updated (concept → v1); install/run instructions; the
      release checklist linked

## Acceptance

- A fresh machine (or clean user account) installs the `.dmg`, launches, and the smoke
  script passes **against the packaged app** — provider-less but fully alive: log, listener,
  MCP, tray, extensions.
- Closing all windows keeps the core serving (webhook still answers, schedule still fires);
  reopening reattaches instantly.
- No path in the bundle references the build machine (verified by the smoke + a grep gate).
- `make release` produces a versioned, tagged, smoke-green artifact.
