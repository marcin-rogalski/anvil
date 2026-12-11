# Capabilities and extensions

Extensions are the only way anything gets _into_ Anvil beyond its core engines. There are no
extension kinds — no "provider type", no "source type". An extension is a package that
registers **capabilities** (the universal callable unit), optionally **views** (React), and
optionally **shipped flows** (data). The no-kinds decision keeps the core small and lets
modules be rearranged during implementation without migrating a taxonomy.

## What exists now

The capability side is code today: `defineCapability`, the registry, the invoke gate with
its permission check, the blackboard and the call context. The extension lifecycle is code
today too: the manifest schema, discovery, hash-pinned approval, buffered-bytes loading
with `api` negotiation, permission gating, shipped-flow install, settings, and the change
watcher — implemented in epic 10 and proven by integration tests against real files and
real SQLite. Views got their shape in epic 14: the manifest declares the contributions the
menu is built from, and `defineView` hands the shell a React component — the author contract
is `docs/ui-shell.md`. What is still deferred is runtime loading of external view
components: first-party views are bundled at build time, external ones render an ErrorState
until the renderer loader exists. The provider pattern at the foot of this page is the
recipe for any provider-like extension; the shipped `omlx.provider` follows it.

## The extension

```ts
// The module — what the loader imports and defines (packages/sdk):
export default defineExtension({
  id: 'acme.models',
  version: '1.2.0',
  api: '^1', // SDK contract version — negotiated at load
  permissions: ['net.local', 'log.emit'],
  settings: z.object({
    // rendered by the design system (docs/ui-shell.md)
    baseUrl: z.string().url(),
    defaultModel: z.string(),
  }),
  capabilities: [listModels, completions], // typed functions, below
});
```

```json
// The manifest (anvil.extension.json) — the declarative half discovery reads:
{
  "id": "acme.models",
  "version": "1.0.0",
  "api": "^1",
  "contributions": {
    "capabilities": ["provider.listModels", "provider.describeModel", "provider.completions"]
  }
}
```

The manifest's capability ids must match the module's registered ones exactly — a
mismatch refuses the load. Shipped flows ride under `contributions.flows` as flow
documents (data), tool declarations under `contributions.tools` — each a name, the
definition the model sees, the capability the action calls and the trust class — and the
loaded fact carries them into the tool directory (`docs/tools.md`). A folder contributing
nothing at all is refused (`noContributions`).

Lifecycle — implemented — carrying Monday's security lessons in corrected form:

1. **Discover** — extension folders under the configured roots are scanned; manifests
   parsed and validated; a broken folder is reported `invalid` with a fact, never a crash.
2. **Approve** — the approvals table (single store, ADR-0003) stores the SHA-256 of the
   exact manifest and module bytes that will be loaded. **Fail-closed**: no registry entry,
   or hashes that no longer match → nothing loads (Monday's D4 fail-open is impossible by
   design). Approval also states the folder's origin: first-party or external.
3. **Load** — the loader imports _the buffered bytes it hashed_ (no read-then-reimport by
   path: Monday's D3 TOCTOU is closed), and checks `api` contract compatibility — a mismatch
   refuses the load instead of drifting (Monday's wire-enum divergence). A capability
   demanding more permission than the manifest granted is refused too.
4. **Run** — capabilities register into the registry; shipped flows install as revisions —
   first-party `active`, external `proposed` (epic 15 gates activation); view contributions
   become the shell's surfaces and inspector views (`docs/ui-shell.md`); manifest
   `contributions.factTypes` register into the type registry, so the log accepts facts of
   those types. A fact type another extension already declared refuses the load
   (`duplicateFactType`) before anything registers.
5. **Change** — any file change invalidates the hash → the extension unloads (capabilities,
   declared fact types and shipped flows) and returns to `pending` until re-approved. The
   dev watcher (a debounced `fs.watch` over the roots) fires the same revalidation.

Settings values are validated against the module's zod schema on every read and every
write; a stale or hand-edited row is refused loudly, an invalid save writes nothing.

There is no OS sandbox in v1 (approved extensions are trusted local code); the SDK is
nevertheless **message-passing shaped and serializable-first**, so moving an extension
behind a process boundary later is an adapter swap, not a redesign.

## The capability contract

A capability is the single callable unit of the system:

```ts
const startReply = defineCapability({
  id: 'provider.startReply',
  description: 'Sends the messages to the model and answers at once with the reply stream.',
  input: z.object({ model: z.string(), messages: z.array(MessageDto) }),
  output: z.object({ streamId: z.string() }),
  async run(input, ctx) {
    /* openStream, push chunks in the background, return the stream id */
  },
});
```

Properties that matter:

- **Typed both ends.** Input and output are zod schemas. The same schema powers: edge
  validation in the designer (output shape ⊇ next node's input shape), node-parameter forms,
  the MCP tool `inputSchema` (zod 4 → JSON Schema natively), and runtime validation of every
  invocation. **One schema, five consumers** — ADR-0008. This is the structural answer to
  Monday's three-copies-of-truth disease.
- **Declared permissions.** Checked at the gate against the caller's granted permissions;
  an extension's manifest grant gates what its capabilities may declare — one demanding
  more is refused at load. An unpermitted effect fails the invocation and appends a fact.
- **Addressable at runtime.** Capabilities live in a registry keyed by id
  (`CapabilityRegistryPort`), which is what makes dynamic binding in flows possible
  (`docs/flows.md`).

## Two invocation surfaces

1. **Direct** — a view, another extension, or an MCP tool calls one capability through
   `InvokeCapabilityPort`. No flow involved. Example: an MCP client calls `sessions.list`
   and renders the result.
2. **Orchestrated** — a flow chains capabilities as nodes (`docs/flows.md`).

Both surfaces go through the same registry, the same validation, the same approval gate.
There is no third path.

## The blackboard

Within a run, capabilities exchange data through a **blackboard** — the run's data object —
rather than by passing large blobs along edges alone. Edges carry primary data; the
blackboard carries lazily-resolved capabilities:

```ts
ctx.triggerFact; // the fact that triggered the run — absent on direct invocations
await ctx.listFacts({ types, after, limit, order }); // read-only log query; desc = latest first
ctx.settings; // the owning extension's saved settings, or undefined
ctx.provide('session', loadSessionInfo); // register a lazy, cacheable getter
ctx.use('session'); // resolve once, cache for the run
ctx.use('memoryHits'); // expensive pulls happen at most once
ctx.set('draft', partial); // ephemeral state, scoped to the run
ctx.emit(fact); // durable — logged, trace-linked
ctx.broadcast(signal); // ephemeral — bus only
ctx.feedViews({ key, data }); // ephemeral — to the owning extension's open views
await ctx.requestApproval({ subject, origin, payloadSnapshot }); // the gate's proposal door
```

A capability reads the log through `ctx.listFacts` — the same keyset query the surfaces use
(`after` is the last seq seen, never an offset; `order: 'desc'` answers for the latest rows)
— and sees the fact that triggered its run through `ctx.triggerFact`. The log tail a
blackboard getter pulls is one of these two doors; the getter caches what either returns for
the run.

An extension's saved settings reach its capabilities on `ctx.settings`. The folder stamps
every capability it registers with the extension that declared it; the gate re-reads the
values on every invocation, validated against the module's schema, so a settings change
takes effect on the next call. Nothing saved reads as `undefined` — a capability parses
with its own schema and fails loudly when the option bag is missing.

- A capability **declares what it provides and what it consumes**; the engine validates the
  declaration before the run starts. A missing capability is a run-error fact, not a crash
  mid-pipeline. This is the extension↔extension dependency mechanism: one extension does not
  know another exists; it just provides or consumes ids.
- Getters cache per run by default and may declare wider scopes (session, TTL). Caching is
  the point: `ctx.use` on a cold key resolves once and is shared by every later consumer —
  no capability re-reads the log or re-searches memory because a sibling stage needed it.
- `feedViews` pushes data to the open views of the capability's own extension: the gate
  stamps the extension id, so a capability cannot feed another extension's views, and a
  capability outside any extension fails when it tries (ADR-0017). It is how a flow drives
  a UI extension's port.
- `emit` vs `broadcast` preserves the fact/signal line (`docs/event-log.md`): blackboard
  state is ephemeral run data; anything durable goes through a fact.
- `requestApproval` is the proposal door of the approval gate (ADR-0020): an agent-originated
  proposal of an operation the class map gates becomes a pending request carrying the payload
  frozen at proposal time, and nothing executes until a human decides. The gate fail-closes
  operation ids it does not know, and a human origin is refused — the door proposes, it never
  executes.

## The provider pattern

The recipe for any provider-like extension: a flow binds a capability id, and any extension
may answer it. The shipped `omlx.provider` speaks oMLX's OpenAI-shaped API: it pushes each
server-sent delta into the reply stream, and its base URL is the extension's setting. The e2e
journeys point the setting at a loopback fixture, so no test reaches a model.

- The provider ships `provider.startReply`, `provider.awaitReply` and `provider.stop`.
  `provider.startReply` takes `{ model, messages }`, opens a stream and returns
  `{ streamId }` at once, while the reply keeps streaming. `provider.awaitReply` takes the
  `streamId`, waits for the end and returns `{ state, text, reason? }`: completed, stopped
  with the words spoken before the stop, or failed. `provider.stop` ends a running stream
  early, so a stopped turn lands in the log with its partial text.
- `provider.listModels` answers the models the server serves that can chat, with their
  context sizes; the flow feeds the list to the view's picker.
- A capability returns before the flow's next node runs, so a provider that returned only
  after the stream closed would hand the view its stream id too late to show the reply live
  or to stop it.
- The chat flow's provider nodes are the capability ids `provider.startReply` and
  `provider.awaitReply`: switching providers
  means switching extensions, no flow document changes, and the view sees nothing move.
- `context.build` supplies the model and the messages — the model one the flow names from
  the session, so the picked model's window governs the plan — and knows no provider. The
  token estimate is four characters to a token, shared with the meter, so what the panel
  shows and what the provider receives are the same numbers.
- Schemas are mirrored structurally between extensions, because a manifest module cannot
  import another's: the chat port and each extension declare the entry and message shapes,
  and the flows' edge check fails the install when they drift.
