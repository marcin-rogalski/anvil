# Epic 11 — HTTP webhooks

**Phase**: C — flows
**Depends on**: 09
**Delivers**: the inbound HTTP surface, working in full: the app owns one localhost
listener; flows declare `http` triggers (method, path, query/headers/body schemas); calls
are schema-validated **at the edge**; unknown routes and bad payloads become rejection
facts; routes live only while their flow is active. Doc: `docs/triggers.md`. ADR: 0006.

## Tasks

- [ ] `HttpListener` (infrastructure/driven, implements the listen half of
      `WebhookEndpoint`): binds **one** localhost port (config via settings; default recorded
      in docs); starts with the app, survives window close (main-process lifetime)
- [ ] `WebhookEndpoint` (infrastructure/driving): route table built from **active** flow
      revisions' `http` triggers; rebuild on flow save/activate/deactivate (event-driven,
      from `ManageFlowUsecase` facts/hooks); `method + path` uniqueness enforced at
      registration — collision → save-time rejection (epic 08 validation) and a
      `webhook.routeCollision` fact if it ever slips through
- [ ] Edge validation: request → match route → validate query/headers (declared subset
      only)/body against the trigger's zod schemas → on success: `202` +
      `trigger.matched` fact + `StartFlowRunUsecase` with the validated payload; on failure:
      `404` + `trigger.rejected` fact (unknown route) or `400` + `trigger.rejected` fact
      (schema mismatch naming the failed field)
- [ ] Fire-and-forget semantics in v1: `202` before the run finishes; run outcome observable
      via trace/waterfall (request/reply via correlation ids is explicitly deferred — noted
      in docs, not silently omitted)
- [ ] Payload size bound (configurable, default recorded): oversized body → `413` +
      rejection fact; never buffered into memory unbounded
- [ ] Deactivation behavior: deactivating a flow removes its routes immediately; calls to
      removed routes hit the 404 path (tested — "disable = off" is a stated semantic)
- [ ] Security posture: localhost bind only (no external interface); no auth in v1
      (documented); shared-secret header validation available as a *declared* header schema
      (mechanism exists, not enforced by default)
- [ ] Integration tests (real listener, real HTTP client): valid call → 202 + run starts +
      facts; unknown path → 404 + fact; bad body → 400 + fact naming field; header subset
      validation; route collision rejected; deactivate → route gone; oversized → 413
- [ ] E2E journey (Playwright not needed — plain HTTP): a temp flow with an http trigger
      fires from a curl-equivalent call and completes
- [ ] Docs: `docs/triggers.md` — mark http trigger implemented; record the chosen default
      port and the fire-and-forget decision if not already stated

## Acceptance

- `curl -X POST localhost:<port>/hooks/test -d '{...}'` against an active flow: 202, run
  executes, `trigger.matched` + run facts in the log.
- Every rejection class writes a fact; the log is a complete record of inbound traffic.
- Deactivating the flow 404s the route on the next call, with a rejection fact.
- One port, one listener, no per-extension servers (boundaries + docs prove the posture).
