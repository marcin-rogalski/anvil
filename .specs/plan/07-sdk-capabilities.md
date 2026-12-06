# Epic 07 — SDK & capability contract

**Phase**: C — flows
**Depends on**: 04, 05
**Delivers**: the universal callable unit, working in full: capabilities are defined with zod
schemas, registered in the registry, and invocable directly with validation and permission
checks. Capabilities exist as code at this point (built-ins/tests); file-based extensions
arrive in epic 10. Doc: `docs/capabilities.md`. ADRs: 0002, 0008.

## Tasks

- [x] `packages/sdk` runtime: `defineCapability({ id, description, input, output,
  permissions, run })` — validates the definition at define-time (id namespace shape,
      schemas are zod, permissions are known tokens); returns an opaque registration object
      (define-time refusal covers a malformed id, non-zod schemas, unknown permission tokens
      and a missing run; the registration carries the descriptor, `run`, and the
      provides/consumes declarations)
- [x] Capability DTOs: input/output types live with the contract (exported from sdk, typed
      by the schema via `z.infer`); `CapabilityDescriptor` (id, description, inputSchema,
      outputSchema, permissions) — the shape the registry, forms (epic 13), and MCP (epic 16)
      all consume
      (`run` is typed by `z.infer` over the declared schemas; the descriptor is the shared
      shape — the registry starts consuming it next)
- [x] `CapabilityRegistryPort` + `InMemoryCapabilityRegistry` (driven): register (duplicate
      id fails), get, list (filtered by permission/tag); registration is process-lifetime —
      epic 10 re-registers from files
      (list filters by permission; a tag filter has no descriptor field to filter on yet —
      the filter shape waits for a consumer that needs one)
- [ ] `InvokeCapabilityUsecase` (driving port + implementation): resolve by id → validate
      input against schema → check declared permissions against the caller's granted
      permissions (v1: caller = internal context; external gate lands with epic 10) → invoke
      `run(input, ctx)` → validate output → return typed result; every failure path appends
      a fact (`capability.invoked`, `capability.rejected`, `capability.failed`) under the
      caller's trace
- [ ] Blackboard (application/services): `ctx.provide(key, factory)` (lazy, cacheable,
      per-run scope + declared wider scopes), `ctx.use(key)` (resolve-once, shared),
      `ctx.set/get` for ephemeral state; provides/consumes declaration types (validated by
      the flow engine in epic 09); `ctx.emit` / `ctx.broadcast` wired to the bus (epic 05);
      `ctx.openStream` / `ctx.attach` wired to the registry (epic 06)
- [ ] `CallContext` type in sdk: what `run(input, ctx)` receives — trace fields, blackboard,
      bus helpers, stream helpers, `logger`; documented as the only surface a capability sees
- [ ] Two reference capabilities (built-in, registered at composition): `system.echo`
      (proves invoke + validation + facts) and `system.now` (proves output validation);
      used by later epics' tests as real (not mocked) dependencies
- [ ] Contract tests: invoke round-trip; invalid input rejected + fact; invalid output
      rejected + fact; unpermitted effect rejected + fact; blackboard lazy-resolution counted
      (factory runs once per scope); provide/consume declaration shapes
- [ ] SDK packaging: `@anvil/sdk` exports only the public surface (knip-clean); version
      field for the `api: "^1"` contract (negotiation lands in epic 10)
- [ ] Docs: `docs/capabilities.md` — mark what is code-level now vs file-level in epic 10;
      ADR only if the ctx surface deviates from the doc

## Acceptance

- A capability defined in a test registers, invokes with validated in/out, and leaves
  `capability.*` facts in the log; an invalid invocation is rejected _as a fact_, not thrown
  past the gate.
- Blackboard: two consumers of one provided key observe a single factory invocation.
- `@anvil/sdk` imports nothing from core internals (boundaries lint proves it).
- Reference capabilities are usable by epic 08–09 tests without mocks.
