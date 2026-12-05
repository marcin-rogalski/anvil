# 8. One zod schema per capability: the single source of truth

- Date: 2026-12-05
- Status: Accepted

## Context

A capability's shape must be enforced and expressed in five places: flow-edge validation in
the designer, node-parameter forms, extension-settings forms, MCP tool `inputSchema`s, and
runtime validation of every invocation. Monday's audit measured the cost of expressing shape
informally: magic Polish substrings as inter-layer protocol, `isSubspaceModel` duplicated in
three copies across two languages, provider contracts re-derived per layer, and a context
bar that guessed model windows by string matching. Any design where the five consumers each
keep their own representation of "the shape" will drift the same way.

## Decision

**Each capability declares its input and output as zod schemas, and every consumer derives
from that declaration:**

- **Edge validation** — the designer checks `output ⊇ next input` at design time using the
  schemas; incompatible edges cannot be drawn/committed.
- **Forms** — the schema→form renderer (zod → JSON Schema) produces node-parameter and
  extension-settings UI from the design system; no per-feature form code.
- **MCP** — `inputSchema` on every tool is the capability's zod schema converted by
  `z.toJSONSchema()` (native in zod 4); agents see exactly what the runtime enforces.
- **Runtime** — every invocation (flow node, direct call, MCP tool call, webhook payload
  against a trigger schema) is validated by the same schema objects at the gate; invalid
  data fails as a fact, never silently.
- Schemas live **with the port/capability contract**, in `packages/sdk` / `packages/core`
  types — consumers import them, they are never copied.

## Consequences

- **Positive**: one shape, five consumers, zero drift by construction; changing a capability
  updates edges, forms, tools, and validation together.
- **Positive**: typed edges are what make the canvas designer *safer than n8n* — n8n's
  JSON-soup expressions are its largest daily-friction source; Anvil's are checked.
- **Positive**: runtime and design-time views of a shape cannot disagree, so "works in the
  editor, fails at runtime" class of bugs is mostly eliminated.
- **Negative**: schemas must be JSON-Schema-convertible for the form renderer and MCP —
  exotic zod features (refinements, transforms with side effects) need discipline or a
  declared `.meta()` escape; a CI schema-parity gate (tooling doc) catches conversion
  failures early.
- **Negative**: zod becomes a load-bearing public dependency of the SDK — extension authors
  write schemas in it. Accepted: TS-native, the owner's ecosystem, and versioned via the
  SDK's `api: "^1"` contract.

## Alternatives considered

- **JSON Schema as the authoring format** — rejected: TS authors lose inference and
  compile-time checking; zod→JSON Schema is one conversion, JSON Schema→zod runtime
  validation is a second library and a second truth.
- **Hand-written forms + hand-written tool schemas** (n8n's declarative-parameters model) —
  rejected: this is the drift source; n8n's own community confirms custom UI and parameter
  representations are its structural weakness.
- **Code-generated schemas from TypeScript types** (type-level only) — rejected: types
  vanish at runtime; validation, forms, and MCP all need runtime schemas. zod gives both
  from one declaration.
- **Per-consumer adapters over a neutral intermediate format** — rejected: an extra
  representation to keep in sync is exactly the multi-copy disease; derivation at the edge
  (one converter per consumer, all fed by zod) is simpler and testable.
