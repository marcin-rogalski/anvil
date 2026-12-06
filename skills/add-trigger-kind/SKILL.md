---

name: add-trigger-kind
description: Add a trigger kind — union member, its driving adapter, MCP surface, contract and e2e tests.
---

# Add a trigger kind

1. Read `docs/triggers.md`: the unified trigger model and why a trigger is never a
   separate subsystem (ADR-0006). Triggers are driving adapters.
2. Add the kind to the trigger union and implement its driving adapter
   (`WebhookEndpoint`, `ScheduleConsumer` style — `docs/naming.md`).
3. Give the driving port its MCP surface: parity is the rule, not an option
   (`docs/mcp.md`, ADR-0007). Sensitive operations route through the approval gate.
4. Tests: contract test beside the adapter against the real adapter; an e2e journey in
   `tests/e2e/` for the user-visible path. Behavior not built yet starts in
   `tests/e2e/awaiting-backend/` and must stay red.
5. Run `make verify`. Sync `docs/` and add the changelog entry unless the commit body
   carries the marker.
