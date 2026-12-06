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

Status: `event`, `manual` and `http` are live — the bus feeds `FactConsumer`, the localhost
listener feeds `WebhookEndpoint`, and surfaces invoke `StartFlowRunUsecase` directly.
`cron`/`once` are pending (epic 12); its section below describes the design it will
implement.

Each kind differs only in _how the payload arrives_; validation, run start, tracing, and
cancellation are shared. A schedule is just another **source**: the scheduler appends
`schedule.fired { scheduleId, at }` facts like any emitter — Monday's audit fault was its
scheduler bypassing the event model; here it _is_ the event model.

## The http trigger

The `http` trigger declares `method` and `path`, plus optional `query`, `headers` and `body`
field declarations: a field name mapped to a primitive type (`"string"`, `"number"`,
`"boolean"`). A flow document is data and data cannot carry zod, so the edge derives the
zod schemas from the declaration at validation time. Declared fields are required, and only
declared fields are validated — a shared secret is declared like `{"X-Shared-Secret":
"string"}` and its presence is the mechanism (value matching awaits a later filter). Query
and header values arrive as strings: `number` must parse, `boolean` is `"true"`/`"false"`,
repeats collapse to the first value, and header names match case-insensitively.

`WebhookEndpoint` validates **at the edge**, before any run starts:

- Unknown method/path → `404` + a `trigger.rejected` fact.
- Schema mismatch → `400` + a `trigger.rejected` fact naming the failed field.
- Body over the size bound → `413` + a `trigger.rejected` fact; the body is drained, never
  buffered whole (bound configurable, default 1 MiB).
- Valid → `202` (fire-and-forget in v1), a `trigger.matched` fact carrying the validated
  payload, and the run starts with that fact as its trigger — `$fact.payload.*` bindings
  read it (as everywhere in the engine, a binding resolves to a capability id; node params
  stay static).

Rejections are facts: the log records every refused call, so a misbehaving sensor or a typo'd
path is observable instead of silently dropped.

**Semantics worth stating:**

1. **`method + path` is unique across active flows.** Two flows may not claim
   `POST /hooks/sensor`: the save that claims an already-owned route is refused with
   `flow.rejected`, and a collision that slips through activation (a proposed flow activated
   after the route was claimed) leaves the route to the lower flow id and records
   `webhook.routeCollision`. Fan-out (one webhook feeding several workflows) is expressed
   the Anvil way: the first flow emits a fact, the others subscribe to it via `event`
   triggers.
2. **A route lives only while its flow is active.** The route table rebuilds on every flow
   lifecycle fact; deactivating a flow deregisters its route at once, and calls to the dead
   route hit the rejection path. "Disable = off" is deliberate — a 404 should never be a
   surprise.
3. **One localhost listener.** The app binds `127.0.0.1` on a single port — default 43117,
   configurable — and extensions never own a port (ADR-0006). There is no auth in v1: the
   bind is localhost-only, and a shared secret is a declared header schema, not enforced
   by default.

Request/reply webhooks (caller awaits a response body) are **not in v1**: they arrive later
via correlation ids — the same mechanism the approval flow will use. Until then the run's
own trace carries its waterfall, and the `trigger.matched` fact links the call to the flow.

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
