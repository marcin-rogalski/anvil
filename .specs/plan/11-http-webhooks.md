# Epic 11 — HTTP webhooks

**Phase**: C — flows
**Depends on**: 09
**Delivers**: the inbound HTTP surface, working in full: the app owns one localhost
listener; flows declare `http` triggers (method, path, query/headers/body schemas); calls
are schema-validated **at the edge**; unknown routes and bad payloads become rejection
facts; routes live only while their flow is active. Doc: `docs/triggers.md`. ADR: 0006.

## Tasks

- [x] `HttpListener` (infrastructure/driven, implements the listen half of
      `WebhookEndpoint`): binds **one** localhost port (config via settings; default recorded
      in docs); starts with the app, survives window close (main-process lifetime)
- [x] `WebhookEndpoint` (infrastructure/driving): route table built from **active** flow
      revisions' `http` triggers; rebuild on flow save/activate/deactivate (event-driven,
      from `ManageFlowUsecase` facts/hooks); `method + path` uniqueness enforced at
      registration — collision → save-time rejection (epic 08 validation) and a
      `webhook.routeCollision` fact if it ever slips through
- [x] Edge validation: request → match route → validate query/headers (declared subset
      only)/body against the trigger's zod schemas → on success: `202` +
      `trigger.matched` fact + `StartFlowRunUsecase` with the validated payload; on failure:
      `404` + `trigger.rejected` fact (unknown route) or `400` + `trigger.rejected` fact
      (schema mismatch naming the failed field)
- [x] Fire-and-forget semantics in v1: `202` before the run finishes; run outcome observable
      via trace/waterfall (request/reply via correlation ids is explicitly deferred — noted
      in docs, not silently omitted)
- [x] Payload size bound (configurable, default recorded): oversized body → `413` +
      rejection fact; never buffered into memory unbounded
- [x] Deactivation behavior: deactivating a flow removes its routes immediately; calls to
      removed routes hit the 404 path (tested — "disable = off" is a stated semantic)
- [x] Security posture: localhost bind only (no external interface); no auth in v1
      (documented); shared-secret header validation available as a _declared_ header schema
      (mechanism exists, not enforced by default)
- [x] Integration tests (real listener, real HTTP client): valid call → 202 + run starts +
      facts; unknown path → 404 + fact; bad body → 400 + fact naming field; header subset
      validation; route collision rejected; deactivate → route gone; oversized → 413
- [x] E2E journey (Playwright not needed — plain HTTP): a temp flow with an http trigger
      fires from a curl-equivalent call and completes
- [x] Docs: `docs/triggers.md` — mark http trigger implemented; record the chosen default
      port and the fire-and-forget decision if not already stated

## Acceptance

- `curl -X POST localhost:<port>/hooks/test -d '{...}'` against an active flow: 202, run
  executes, `trigger.matched` + run facts in the log.
- Every rejection class writes a fact; the log is a complete record of inbound traffic.
- Deactivating the flow 404s the route on the next call, with a rejection fact.
- One port, one listener, no per-extension servers (boundaries + docs prove the posture).

## Deviations

- The port and body bound are construction config (`composedDriving`'s `DrivingConfig`);
  the shell reads them from settings and passes them when it wires the app (epic 14, the
  watcher-roots precedent). The defaults (port 43117, 1 MiB) live on `HttpListener` and are
  recorded in `docs/triggers.md`.
- `composedDriving` builds the listener but does not start it: "starts with the app,
  survives window close" is the shell's main-process wiring (epic 14). Tests start and stop
  it themselves, as they must — an open handle keeps a vitest worker alive.
- The validated payload rides the run as its trigger fact: `$fact.payload.*` bindings read
  it. Per the epic-09 engine semantics a binding resolves to a capability id and node
  input stays params + edges, so payload-as-node-data is not in v1.
- A field declaration is a flat field-name → primitive-type map (`'string' | 'number' |
  'boolean'`); nested body shapes are deferred. Declared fields are required; only declared
  fields are validated; query/header values coerce (a number must parse, a boolean is
  `"true"`/`"false"`), repeats collapse to the first value, header names match
  case-insensitively.
- An undeclared body is logged best-effort parsed (raw text when unparseable); undeclared
  query/headers are not logged — the declared subset is the record's principle.
- `webhook.routeCollision` re-records on every rebuild while a collision stands (the log
  records scans, not state transitions — the epic-10 precedent).
- The e2e journey landed as a hexagon integration test (the full composed graph, real
  listener, real fetch): `tests/e2e` is the Electron window harness, and the task itself
  said Playwright was not needed.
- `composedDriving` returns `{factConsumer, webhook, webhookListener}` (was `FactConsumer[]`)
  and takes the driven adapters plus config — the endpoint builds its route table from
  `FlowStorePort`.
