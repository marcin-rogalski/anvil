# Epic 19 — Distribution

**Phase**: E — proof
**Depends on**: 18
**Delivers**: a shippable local app: packaged `.app`/`.dmg`, tray residency (core keeps
running with windows closed), icons, local install path, and a release smoke proving the
packaged artifact behaves like dev — including the listener, extensions dir, and MCP mount
surviving packaging (Monday's B1: release builds that can't find their runtime are the
failure this epic exists to prevent).

## Tasks

- [x] Packaging: electron-builder (or electron-vite's bundler path — decision recorded)
      producing `.app` + `.dmg`; app identity, icons (generate from a source PNG), version
      from package.json; no build-machine paths baked in (audit every absolute path —
      Monday's sidecar-path lesson applied to Electron)
- [x] Tray residency: menu-bar item with open/settings/quit; closing windows keeps the main
      process (log, listener, scheduler, MCP) alive; reopening windows reattaches; tray icon
      states (idle / run active / pending approvals)
- [x] Data locations: app data under `~/Library/Application Support/Anvil/` (database,
      extensions dir, settings); user extensions dir documented; first-run initialization
      (migrations, seed types, default settings) — all idempotent
- [x] Packaged-artifact smoke (release gate): build → install to /Applications → launch →
      verify: window opens, log query works, webhook listener answers on its port, MCP HTTP
      mount lists tools, an approved extension loads, a scheduled flow fires — all against
      the **packaged** app, scripted (`.scripts/smoke-release.mjs`)
- [x] `make install-local` + `make release` targets; release checklist in
      `.specs/workflow.md` (version bump, changelog note, smoke green, tag)
- [x] Update posture: v1 = manual reinstall (documented); no auto-update machinery (scope
      decision recorded — adding it later is additive)
- [x] Crash honesty: uncaught main-process errors surface as a dialog + fact (`app.crashed`
      with stack), never a silent zombie; renderer crash shows ErrorState with reload
- [x] Docs: README status line updated (concept → v1); install/run instructions; the
      release checklist linked

## Acceptance

- A fresh machine (or clean user account) installs the `.dmg`, launches, and the smoke
  script passes **against the packaged app** — provider-less but fully alive: log, listener,
  MCP, tray, extensions.
- Closing all windows keeps the core serving (webhook still answers, schedule still fires);
  reopening reattaches instantly.
- No path in the bundle references the build machine (verified by the smoke + a grep gate).
- `make release` produces a versioned, tagged, smoke-green artifact.

## Shipped evidence

- **Packaging** — `pnpm build:app` exits 0 and produces `release/Anvil-<version>-arm64.dmg`
  plus `release/mac-arm64/Anvil.app`; the asar carries `out/`, the shipped extensions and
  `build/tray/`; the packaged app starts from the asar and loads all eight first-party
  extensions (startup probe: eight approvals, flows active, window titled Anvil).
- **Tray residency** — `trayStatus.unit.test.ts` covers the state machine; the packaged
  probe closed every window and the webhook still answered 202 with the process alive and
  no tray error on stderr; the menu carries open, settings and quit, and the icon shows
  idle, a running flow or a waiting approval.
- **Data locations** — the two-start probe over one profile: `anvil.db` and `extensions/`
  appear on the first start, the second start answers the webhook and finds the flows
  active from persisted state; `docs/ui-shell.md` pins the paths.
- **Smoke** — `make smoke` reports zero failures against the packaged app — both the build
  directory and the copy installed in `/Applications`: window, shell, webhook 202, MCP
  `tools/list`, `sensor.record` read back through `capabilities.list`, log rows, one
  `schedule.fired`, and a clean grep for build-machine paths. The installed run exposed two
  packaging faults: the sdk runtime bundle resolved its external zod by walking out of the
  app bundle, so only a checkout's `node_modules` answered and `/Applications` loaded no
  extensions; the bundle now inlines zod. `install-local` copies with `ditto` because
  `cpSync` resolves the framework symlinks into absolute paths back into the build tree.
- **Targets and checklist** — `make smoke`, `make install-local`, `make release`; the
  checklist lives in `.specs/workflow.md` under "Release checklist".
- **Update posture** — README status line and install section; `publish: null` in
  `electron-builder.yml` with the reason in a comment.
- **Crash honesty** — `shell.int.test.ts` records `app.crashed` under the system source;
  the packaged probe killed a renderer helper and read the fact back with its reason and
  exit code; `crash-route.spec.ts` walks the error state and its Reload button.
- **Docs** — README status, install and release instructions; `docs/ui-shell.md` gains the
  residency rewrite and the data-location table.

## Deviations

1. The Make target is `install-local`, not the plan's `install:local` — make forbids colons
   in target names; the plan line was renamed to match reality.
2. A crashed renderer shows the ErrorState on a renderer route (`#crashed`), not on a page
   the dead process paints: main reloads the window onto the route and the route's Reload
   button reopens the shell.
3. The `app.crashed` fact is recorded by the shell under the system source; the renderer's
   `facts.record` door pins the view source, and a crash is not a view's to report.
4. `window-all-closed` is a no-op on every platform; v1 ships macOS, where staying resident
   with zero windows is already the default.
5. The smoke launches the app twice: ScheduleConsumer registers active heads at startup and
   on flow facts, so the seeded once-schedule is inserted between the two launches.
6. No ADR for the update posture: the workflow's ADR rule excludes what a doc states
   without an argument; it lives in the README and in the `electron-builder.yml` comment.
7. The build is unsigned: this machine holds no Developer ID identity, so the `.dmg` ships
   unsigned and the app runs from the terminal or under a Gatekeeper override. Notarisation
   stays out of v1.
8. The tray icons are generated monochrome templates (`.scripts/make-tray-icons.mjs`), not
   designed assets; state reads as silhouette — plain anvil, motion lines, badge dot.
