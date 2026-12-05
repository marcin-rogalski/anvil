# 6. Unified trigger model: triggers are driving adapters

- Date: 2026-12-05
- Status: Accepted

## Context

Anvil must react to four fundamentally different inputs: facts on the bus (including sensor
events from webhooks), HTTP calls, time (cron/one-shot), and direct human/agent invocation.
The naive design grows one subsystem per input — a webhook server, a cron runner, a queue —
each with its own storage, its own lifecycle, and its own path into the app. Monday's audit
found exactly this disease: its scheduler "bypassed the event model entirely", appending
special call paths beside the journal.

## Decision

**One mechanism, four trigger kinds, three thin inbound adapters:**

- A flow declares its `trigger`: `event { type, filter? }`, `http { method, path, query?,
  headers?, body? }`, `cron {…}` / `once {…}`, or `manual`.
- Driving adapters — `FactConsumer` (bus), `WebhookEndpoint` (HTTP listener),
  `ScheduleConsumer` (scheduler) — do one identical job: **match an active flow's trigger →
  hand it a validated payload → start a run** via `StartFlowRunUsecase`. Manual invocation
  (UI/MCP) is the fourth, already-a-driving-adapter case.
- The scheduler is a **source**: it appends `schedule.fired` facts like any emitter. There
  is no tick loop inside an extension and no cron-specific machinery — "the rules are
  flows".
- HTTP payloads are schema-validated **at the edge** (zod schemas from the trigger
  declaration): unknown route → 404 + rejection fact; mismatch → 400 + rejection fact;
  valid → 202 + `trigger.matched` fact + run.
- **`method + path` is unique across active flows**; fan-out is expressed by the matched
  flow emitting a fact that other flows' event triggers subscribe to.
- **A route or schedule lives only while its flow is active**; deactivating deregisters it,
  and calls to dead routes hit the rejection path.

## Consequences

- **Positive**: webhooks, cron, event reactions, and manual runs share tracing,
  cancellation, rejection facts, MCP exposure, and the approval gate — one audit surface
  instead of four.
- **Positive**: adding a future input type (MQTT, BLE, ACP messages) means writing one
  adapter that emits facts or matches triggers; no new subsystem, and the scheduler pattern
  already proves it (it is just a source).
- **Positive**: the log records every refused call and every fire — observability by
  construction.
- **Negative**: fire-and-forget HTTP only in v1 (202 + run); request/reply webhooks wait
  for correlation ids — a later addition to the same adapter, not a redesign.
- **Negative**: uniqueness on `method + path` forces fan-out through an extra fact hop;
  accepted for an unambiguous route table.

## Alternatives considered

- **Per-input subsystems** (dedicated webhook module, cron module, queue module) — rejected:
  four lifecycles, four storage decisions, four paths into the app; this is precisely the
  bypass pattern Monday's audit penalized.
- **Everything-through-events only** (webhook adapter emits facts; all reactions are event
  triggers; no http/cron trigger kinds) — rejected as the *sole* model: it hides the
  request's schema and route identity from the flow that owns it, scatters one feature
  (a webhook endpoint) across adapter config + separate subscriber flows, and makes
  per-route validation ownership unclear. Trigger kinds keep the declaration on the flow.
- **Extensions own their listeners** (`net.listen` servers) — rejected as the primary path:
  N ports, N validation stories, no unified rejection facts; kept only as an escape hatch
  for exotic non-HTTP protocols, permission-gated.
- **A first-class "automation/rules" module** beside flows — rejected: rules *are* flows
  with schedule triggers; a second concept would diverge from the first (Monday's
  three-copies lesson).
