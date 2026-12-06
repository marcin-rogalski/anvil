---

name: add-capability
description: Add a typed capability — zod schema, implementation behind its port, registration, contract test.
---

# Add a capability

1. Read `docs/capabilities.md` first: the contract (zod input/output, permissions,
   blackboard access) and why one schema powers edge validation, forms and MCP tools
   (ADR-0008).
2. Declare the input and output schemas with zod. They are the single source of truth —
   do not hand-write a second type beside them.
3. Implement the operation. If it crosses a layer, put the interface in
   `application/ports/` and the implementation in `infrastructure/`; names follow
   `docs/naming.md`.
4. Register the capability where its owner lives: an extension manifest, or the core
   registry once it exists.
5. Tests ship in the same commit: colocated unit tests, plus a contract test beside the
   adapter exercising the real thing — no mocking SQLite, the bus or the loader
   (`.specs/workflow.md`).
6. Run `make verify`. Sync `docs/` and add the changelog entry unless the commit body
   carries the marker (`.specs/workflow.md`).
