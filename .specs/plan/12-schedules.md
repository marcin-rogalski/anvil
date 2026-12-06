# Epic 12 — Schedules

**Phase**: C — flows
**Depends on**: 09
**Delivers**: time as a trigger, working in full: `SchedulerPort` + `NodeCronScheduler`
register the cron/once triggers of active flows; on fire, the scheduler appends
`schedule.fired` facts like any source (it _is_ the event model, per ADR-0006);
`ScheduleConsumer` starts the runs; `once` self-deregisters. No cron machinery inside
extensions — the rules are flows. Doc: `docs/triggers.md`.

## Tasks

- [x] `SchedulerPort` (driven): `register(scheduleId, spec)` / `unregister(scheduleId)` /
      `runNow(scheduleId)`; spec = cron expression or one-shot instant; implementation
      `NodeCronScheduler` (infrastructure/driven) — ticks, resolves due schedules, emits
- [x] Registration lifecycle: driven by flow state — activating a flow with a `cron`/`once`
      trigger registers it; deactivating/unsetting removes it (event-driven off
      `ManageFlowUsecase` facts, same hook point as epic 11's route table); boot re-registers
      all active schedules (crash-safe: scheduler state is derived, never authoritative)
- [x] Firing: due schedule → `schedule.fired { scheduleId, flowId, revisionId, at }` fact
      via `RecordEventUsecase` (source: `scheduler`) → `ScheduleConsumer` (infrastructure/
      driving) matches it to the flow and calls `StartFlowRunUsecase` — the fire path is
      fact → consumer → run, identical in shape to event triggers
- [x] `once` semantics: fires, appends its fact, **self-deregisters** (and the revision's
      trigger is marked spent in the store — a spent `once` never re-fires after reboot)
- [x] Missed-fire policy: if the app was down at fire time, `once` schedules older than a
      configurable grace mark as `missed` (fact `schedule.missed`, no run) — decided,
      recorded, never silently skipped; cron schedules simply resume at the next tick
- [x] Overlap policy: a schedule whose previous run is still active does not double-start —
      skip + `schedule.skippedOverlap` fact (policy recorded in docs; configurable later)
- [x] Timezone/DST: cron specs evaluated in the system timezone by default with an optional
      per-schedule tz field in the trigger schema (decision recorded; tests cover a DST
      boundary)
- [x] Management usecases: `ListSchedules` (active registrations derived from flow store +
      scheduler state), `RunScheduleNow` (manual fire through the same fact path — testable
      without waiting)
- [x] Integration tests: cron trigger fires end-to-end (short-interval test cron); once fires
      and self-deregisters (and survives a simulated reboot as spent); deactivate →
      deregistered → never fires; overlap skip; missed-fire marking; DST boundary case
- [x] Docs: `docs/triggers.md` — mark cron/once implemented; record the missed-fire and
      overlap decisions

## Acceptance

- A flow with a `*/1 * * * * *`-style test trigger fires unattended and its runs appear as
  facts + waterfalls.
- A `once` flow fires exactly once across an app restart.
- Deactivating a scheduled flow guarantees no further fires (test: deactivate → wait past
  the schedule → no facts).
- The scheduler holds no authoritative state: deleting its runtime and rebooting reconstructs
  it from the flow store.

## Deviations

- There is no `SchedulerPort`. No application-layer question needs the timer:
  `RunScheduleNowUsecase` appends the `schedule.fired` fact itself and `ListSchedulesUsecase`
  derives from the flow store — so the timer is a concrete driven adapter
  (`NodeCronScheduler`), taken by its driving counterpart at composition, exactly as
  `WebhookEndpoint` takes `HttpListener` (the epic-11 precedent). `runNow` is not on the
  timer: the manual fire appends the fact directly, and the consumer cannot tell it from a
  tick.
- The timer is dumb by design (`HttpListener` precedent): due schedules go to a handler
  wired at `start()`; the handler (`ScheduleConsumer`) records the fact and owns the policy
  (spent, missed, overlap). The plan's "NodeCronScheduler … emits" lands as: the scheduler
  surface emits, through its handler.
- The plan leaves the registration-lifecycle owner unnamed; it lives inside
  `ScheduleConsumer`, mirroring `WebhookEndpoint`'s route table — the table and the fire
  path share one schedule→flow mapping. Re-registering an unchanged spec keeps its fire
  state, so a lifecycle fact cannot let a schedule fire twice in one minute.
- `scheduleId` equals `flowId` in v1 (a flow carries one trigger); the fact carries both,
  per the plan's payload shape.
- A cron expression carries five fields (minute granularity, the documented format) or six
  (second first), so a test schedule can fire within seconds; save validates both against
  one bounds table (`domain/CronFields`) shared with the matcher. Day-of-month and
  day-of-week intersect — cron's either-or rule for the two date fields is not implemented.
- The missed grace defaults to 5 minutes and is passed as `DrivingConfig.scheduleMissedGraceMs`
  (settings wiring lands in epic 14, the watcher-roots precedent). The grace applies at due
  time as well as at boot: a `once` the app was asleep past is missed, not fired late.
- The overlap guard blocks a schedule fire while any run of the flow is live (manual, event
  or schedule); manual runs themselves are unguarded.
- The e2e journey landed as hexagon integration tests (the full composed graph, real clock):
  `tests/e2e` is the Electron window harness, matching epic 11.
- DST: wall-clock matching in the schedule's zone — a skipped time does not fire that day,
  an ambiguous time fires once (the dedup key is the wall-clock time at the expression's
  granularity). Both boundaries are covered by scheduler unit tests with an injected clock.
