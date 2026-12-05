# Epic 12 — Schedules

**Phase**: C — flows
**Depends on**: 09
**Delivers**: time as a trigger, working in full: `SchedulerPort` + `NodeCronScheduler`
register the cron/once triggers of active flows; on fire, the scheduler appends
`schedule.fired` facts like any source (it _is_ the event model, per ADR-0006);
`ScheduleConsumer` starts the runs; `once` self-deregisters. No cron machinery inside
extensions — the rules are flows. Doc: `docs/triggers.md`.

## Tasks

- [ ] `SchedulerPort` (driven): `register(scheduleId, spec)` / `unregister(scheduleId)` /
      `runNow(scheduleId)`; spec = cron expression or one-shot instant; implementation
      `NodeCronScheduler` (infrastructure/driven) — ticks, resolves due schedules, emits
- [ ] Registration lifecycle: driven by flow state — activating a flow with a `cron`/`once`
      trigger registers it; deactivating/unsetting removes it (event-driven off
      `ManageFlowUsecase` facts, same hook point as epic 11's route table); boot re-registers
      all active schedules (crash-safe: scheduler state is derived, never authoritative)
- [ ] Firing: due schedule → `schedule.fired { scheduleId, flowId, revisionId, at }` fact
      via `RecordEventUsecase` (source: `scheduler`) → `ScheduleConsumer` (infrastructure/
      driving) matches it to the flow and calls `StartFlowRunUsecase` — the fire path is
      fact → consumer → run, identical in shape to event triggers
- [ ] `once` semantics: fires, appends its fact, **self-deregisters** (and the revision's
      trigger is marked spent in the store — a spent `once` never re-fires after reboot)
- [ ] Missed-fire policy: if the app was down at fire time, `once` schedules older than a
      configurable grace mark as `missed` (fact `schedule.missed`, no run) — decided,
      recorded, never silently skipped; cron schedules simply resume at the next tick
- [ ] Overlap policy: a schedule whose previous run is still active does not double-start —
      skip + `schedule.skippedOverlap` fact (policy recorded in docs; configurable later)
- [ ] Timezone/DST: cron specs evaluated in the system timezone by default with an optional
      per-schedule tz field in the trigger schema (decision recorded; tests cover a DST
      boundary)
- [ ] Management usecases: `ListSchedules` (active registrations derived from flow store +
      scheduler state), `RunScheduleNow` (manual fire through the same fact path — testable
      without waiting)
- [ ] Integration tests: cron trigger fires end-to-end (short-interval test cron); once fires
      and self-deregisters (and survives a simulated reboot as spent); deactivate →
      deregistered → never fires; overlap skip; missed-fire marking; DST boundary case
- [ ] Docs: `docs/triggers.md` — mark cron/once implemented; record the missed-fire and
      overlap decisions

## Acceptance

- A flow with a `*/1 * * * * *`-style test trigger fires unattended and its runs appear as
  facts + waterfalls.
- A `once` flow fires exactly once across an app restart.
- Deactivating a scheduled flow guarantees no further fires (test: deactivate → wait past
  the schedule → no facts).
- The scheduler holds no authoritative state: deleting its runtime and rebooting reconstructs
  it from the flow store.
