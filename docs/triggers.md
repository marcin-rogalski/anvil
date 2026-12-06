# Triggers

The unified trigger model (ADR-0006): **triggers are driving adapters, flows are the
application layer.** Webhooks, cron jobs, event reactions, and manual invocations are not
four mechanisms — they are one mechanism (a flow declaring a trigger) fed by three thin
inbound adapters plus the UI/MCP surface. Every adapter does the identical thing:

> **Match an active flow's trigger → hand it a validated payload → start a run.**

## The four trigger kinds

| Trigger         | Declared on the flow                                                                   | Fed by                                      |
| --------------- | -------------------------------------------------------------------------------------- | ------------------------------------------- |
| `event`         | `{ kind: "event", type: "sensor.temp.threshold", filter? }`                            | bus — `FactConsumer` matches appended facts |
| `http`          | `{ kind: "http", method, path, query?, headers?, body? }`                              | HTTP listener — `WebhookEndpoint`           |
| `cron` / `once` | `{ kind: "cron", cron: "*/5 * * * *" }` / `{ kind: "once", once: "2026-12-06T09:00" }` | scheduler — `ScheduleConsumer`              |
| `manual`        | `{ kind: "manual" }`                                                                   | invoked directly from UI or MCP             |

The union discriminates on `kind`, the one field every declaration carries.

Status: `event` and `manual` are live — the bus feeds `FactConsumer`, and surfaces invoke
`StartFlowRunUsecase` directly. `http` and `cron`/`once` are pending (epics 11, 12); their
sections below describe the design they will implement.

Each kind differs only in _how the payload arrives_; validation, run start, tracing, and
cancellation are shared. A schedule is just another **source**: the scheduler appends
`schedule.fired { scheduleId, at }` facts like any emitter — Monday's audit fault was its
scheduler bypassing the event model; here it _is_ the event model.

## The http trigger

The `http` trigger declares `method` and `path`, and optionally zod schemas for `query`,
specific `headers` (a shared secret, content-type — not the whole header bag), and `body`.
The listener validates **at the edge**, before any run starts:

- Unknown method/path → `404` + a `trigger.rejected` fact.
- Schema mismatch → `400` + a `trigger.rejected` fact naming the failed field.
- Valid → `202` (fire-and-forget in v1), a `trigger.matched` fact, and the run starts with
  the validated payload as input.

Rejections are facts: the log records every refused call, so a misbehaving sensor or a typo'd
path is observable instead of silently dropped.

**Semantics worth stating:**

1. **`method + path` is unique across active flows.** Two flows may not claim
   `POST /hooks/sensor` — the route table must be unambiguous. Fan-out (one webhook feeding
   several workflows) is expressed the Anvil way: the first flow emits a fact, the others
   subscribe to it via `event` triggers.
2. **A route lives only while its flow is active.** Deactivating a flow deregisters its HTTP
   route and cron schedule; calls to a dead route hit the rejection path. "Disable = off" is
   deliberate — a 404 should never be a surprise.

Request/reply webhooks (caller awaits a response body) are **not in v1**: they arrive later
via correlation ids — the same mechanism the approval flow will use.

## The scheduler

`SchedulerPort` (driven; `NodeCronScheduler` adapter) registers the cron/once triggers of
active flows and fires `schedule.fired` facts on tick. There is no tick loop inside an
extension and no special "cron extension" machinery: _the rules are flows_. A first-party
`schedules` extension (capabilities + view) manages them — `schedule.list`,
`schedule.create`, `schedule.runNow` — which is consistent with the no-kinds rule:
capabilities, views, shipped flows, nothing more.

`once` is the one-shot variant (your `one_time_run`): it fires, appends its fact, and
deregisters itself.

## Manual invocation

`manual` triggers close the loop for surfaces that are not sockets or timers: the flow
designer's "Run now" button and the MCP tool `flow.run` both start runs through the same
usecase. An agent can therefore trigger, inspect, and (as `proposed`) author flows over MCP
like any other surface — see `docs/mcp.md`.
