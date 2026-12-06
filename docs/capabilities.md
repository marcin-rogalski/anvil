# Capabilities and extensions

Extensions are the only way anything gets _into_ Anvil beyond its core engines. There are no
extension kinds — no "provider type", no "source type". An extension is a package that
registers **capabilities** (the universal callable unit), optionally **views** (React), and
optionally **shipped flows** (data). The no-kinds decision keeps the core small and lets
modules be rearranged during implementation without migrating a taxonomy.

## What exists now, and what arrives in epic 10

The capability side of this doc is code today: `defineCapability`, the registry, the invoke
gate with its permission check, the blackboard and the call context are implemented and
tested. The extension lifecycle — `defineExtension`, discovery, approval, loading from
files, `api` negotiation, settings, views, shipped flows — is epic 10; until then
capabilities are built-ins and test-defined code registered at composition.

## The extension

```ts
// what an extension author writes against (packages/sdk):
export default defineExtension({
  id: 'omlx-provider',
  version: '1.2.0',
  api: '^1', // SDK contract version — negotiated at load
  permissions: ['net.local', 'log.emit'],
  settings: z.object({
    // rendered by the design system (docs/ui-shell.md)
    baseUrl: z.string().url(),
    defaultModel: z.string(),
  }),
  capabilities: [listModels, chat], // typed functions, below
  views: [chatView], // optional React contributions
  flows: [agentTurn], // optional shipped flow documents (data)
});
```

Lifecycle, carrying Monday's security lessons in corrected form:

1. **Discover** — extension folders are scanned; manifests parsed and validated.
2. **Approve** — an approved-extensions registry stores the SHA-256 of the exact bytes that
   will be loaded. **Fail-closed**: no registry entry → nothing loads (Monday's D4 fail-open
   is impossible by design).
3. **Load** — the loader imports _the buffered bytes it hashed_ (no read-then-reimport by
   path: Monday's D3 TOCTOU is closed), and checks `api` contract compatibility — a mismatch
   refuses the load instead of drifting (Monday's wire-enum divergence).
4. **Run** — capabilities register into the registry; views and flows contribute to the shell.
5. **Change** — any file change invalidates the hash → the extension unloads and returns to
   `pending` until re-approved. Hot reload in dev follows the same gate.

There is no OS sandbox in v1 (approved extensions are trusted local code); the SDK is
nevertheless **message-passing shaped and serializable-first**, so moving an extension
behind a process boundary later is an adapter swap, not a redesign.

## The capability contract

A capability is the single callable unit of the system:

```ts
const chat = defineCapability({
  id: 'provider.chat',
  description: 'Stream a completion from an oMLX model',
  input: z.object({ plan: ContextPlanDto, modelRef: z.string() }),
  output: ReplyDto,
  permissions: ['net.local'],
  async run(input, ctx) {
    /* blackboard, ctx.emit/ctx.broadcast */
  },
});
```

Properties that matter:

- **Typed both ends.** Input and output are zod schemas. The same schema powers: edge
  validation in the designer (output shape ⊇ next node's input shape), node-parameter forms,
  the MCP tool `inputSchema` (zod 4 → JSON Schema natively), and runtime validation of every
  invocation. **One schema, five consumers** — ADR-0008. This is the structural answer to
  Monday's three-copies-of-truth disease.
- **Declared permissions.** Checked at the gate against the caller's granted permissions
  (v1: the internal context; the approved manifest arrives with epic 10); an unpermitted
  effect fails the invocation and appends a fact.
- **Addressable at runtime.** Capabilities live in a registry keyed by id
  (`CapabilityRegistryPort`), which is what makes dynamic binding in flows possible
  (`docs/flows.md`).

## Two invocation surfaces

1. **Direct** — a view, another extension, or an MCP tool calls one capability through
   `InvokeCapabilityPort`. No flow involved. Example: the chat view's model dropdown calls
   `provider.list_models` and renders the result.
2. **Orchestrated** — a flow chains capabilities as nodes (`docs/flows.md`).

Both surfaces go through the same registry, the same validation, the same approval gate.
There is no third path.

## The blackboard

Within a run, capabilities exchange data through a **blackboard** — the run's data object —
rather than by passing large blobs along edges alone. Edges carry primary data; the
blackboard carries lazily-resolved capabilities:

```ts
ctx.provide('session', loadSessionInfo); // register a lazy, cacheable getter
ctx.use('session'); // resolve once, cache for the run
ctx.use('memoryHits'); // expensive pulls happen at most once
ctx.set('draft', partial); // ephemeral state, scoped to the run
ctx.emit(fact); // durable — logged, trace-linked
ctx.broadcast(signal); // ephemeral — bus only
```

- A capability **declares what it provides and what it consumes**; the engine validates the
  declaration before the run starts. A missing provider is a run-error fact, not a crash
  mid-pipeline. This is the extension↔extension dependency mechanism: the session extension
  does not know the context assembler exists; it just provides `session`.
- Getters cache per run by default and may declare wider scopes (session, TTL). Caching is
  the point: `ctx.use` on a cold key resolves once and is shared by every later consumer —
  no capability re-reads the log or re-searches memory because a sibling stage needed it.
- `emit` vs `broadcast` preserves the fact/signal line (`docs/event-log.md`): blackboard
  state is ephemeral run data; anything durable goes through a fact.
