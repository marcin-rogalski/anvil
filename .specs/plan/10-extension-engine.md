# Epic 10 — Extension engine

**Phase**: C — flows
**Depends on**: 07, 08
**Delivers**: file-based extensions, working in full and security-correct: manifests
validated, discovery, approval with hash pinning of **the exact bytes loaded** (fail-closed,
no TOCTOU), API-version negotiation, permission enforcement, lifecycle (change → pending,
disable), shipped-flow registration, and dev hot reload. Doc: `docs/capabilities.md`.

## Tasks

- [x] Manifest schema (zod, sdk): `id`, `version`, `api: "^N"`, `permissions[]`,
      `settings` schema, contributions — `capabilities` (module exports), `views` (deferred
      to epic 14 — parsed and stored now), `flows` (documents), declared fact types
- [x] Discovery: scan `extensions/` (first-party, shipped) and the user extensions dir
      (`~/.anvil/extensions/<id>/`); parse manifests; invalid manifest → extension in
      `invalid` state with a fact, never a crash
- [x] Approval registry (`SqliteApprovalStore` or JSON — decision in tasks): stores
      `{ extensionId, contentHash, approvedAt, manifestHash }` **outside** the extension
      folder (Monday's layout mistake); **fail-closed**: no registry ⇒ nothing loads
      (Monday D4 inverted); `ApproveExtension` / `RevokeExtension` usecases appending
      `extension.approved` / `extension.revoked` facts
- [x] Hash-and-load without TOCTOU: loader reads bytes → hashes → **imports the buffered
      bytes** (`import(data:` URL / module-runner over buffer), never re-reads by path
      (Monday D3 closed); a test mutates the file between hash and import attempts and
      proves the loaded module is the hashed one
- [ ] API version negotiation: extension `api: "^1"` vs sdk contract version — mismatch
      refuses the load with `extension.loadRejected` fact (Monday's unversioned-wire lesson)
- [x] Capability registration: loaded extension's capabilities register into
      `CapabilityRegistryPort` with the extension's **granted permissions** as the caller
      identity; `InvokeCapabilityUsecase` (epic 07) enforces them — unpermitted effect
      → `capability.rejected` fact
- [x] Lifecycle: file change (dev watch, debounced) → hash mismatch → unload + status
      `pending` (re-approval required); `DeactivateExtension` → unload + deregister
      capabilities/flows/triggers; reactivation revalidates everything
- [x] Shipped flows: extension `flows` install as revisions via `ManageFlowUsecase` —
      first-party extensions ship `active`, user/agent-sourced ship `proposed` (epic 15
      gates activation); flow facts carry the extension id as author source
- [ ] Settings storage: per-extension values validated against the manifest schema on every
      read (stale/hand-edited values fail loudly); `GetExtensionSettings` /
      `SaveExtensionSettings` usecases (UI lands epic 14)
- [x] `ExtensionLoader` contract tested with real files in temp dirs (no mocks): approve →
      load → invoke → mutate file → pending → re-approve → reload
- [ ] Docs: `docs/capabilities.md` lifecycle section — mark implemented; ADR if the storage
      choice for approvals deviates from ADR-0003's single-store decision (it shouldn't)

## Acceptance

- An extension file dropped into the user dir stays `pending` until approved; after
  approval its capabilities appear in the registry and invoke with enforced permissions.
- Deleting/altering any byte of an approved extension returns it to `pending` — the loaded
  module is provably the hashed bytes (TOCTOU test).
- Running the sidecar-less loader with an empty approval registry loads **nothing**.
- An extension shipping a flow: install → revision exists → (first-party: active and
  triggerable; user: proposed and inert).
- All of the above proven by integration tests against real files and real SQLite.

## Deviations

- The `settings` zod schema lives in the module's `defineExtension`, not in the manifest: a
  JSON manifest cannot carry zod, and two settings schemas would be two sources of truth
  (ADR-0008). Settings are validated against the module's schema on every read.
- An extension is `anvil.extension.json` (manifest) plus a single `index.js` module. v1 does
  not support multi-file extensions: a data-URL import has no base for relative resolution.
- Views are parsed and stored as opaque records until epic 14 gives them a shape.
- API negotiation is v1-simple: the manifest's `api` caret major must equal the sdk's
  `SDK_API_CONTRACT` major.
- The loader also requires the module's capability ids to equal the manifest's
  `contributions.capabilities`: the declarative half must not under- or over-state what the
  module provides (a mismatch is a refused load).
- Discovery takes its roots as input; the first-party `extensions/` and the user dir
  (`~/.anvil/extensions/<id>/`) are the shell's to supply — the wiring lands with the UI
  (epic 14).
- Discovery records `extension.invalid` on every scan; a folder that stays invalid is
  recorded again (the log shows the scans, not state transitions).
- Revoking an extension that was never approved is silent, mirroring the approval store;
  the fact still records the revocation.
- User-origin flows carry author `agent`: revision status follows author (`agent` →
  `proposed`), and the plan's user/agent class maps onto the store's existing `FlowAuthor`
  union; the origin itself rides in the `flow.saved` payload as `extensionId`.
- A shipped-flow install refusal surfaces as the `flow.rejected` fact from
  `SaveFlowUsecase`; the approval result reports the approval and the load, not the
  installs.
- Extension capabilities carry no implicit permissions at invocation: the manifest's grant
  gates what a capability may declare (the loader refuses more), and the gate checks the
  caller's explicit grants — a flow grants nothing in v1, so a permissioned capability
  refuses flow invocation with `capability.rejected`; flow-level grants are a future epic.
- The change watcher watches the roots it is given, not every loaded directory: an
  extension approved from outside a watched root stays loaded until something else
  revalidates it. It watches the realpath (symlinked temp dirs break FSEvents) but maps
  event paths back onto the caller's root, so directories match what the loader stored.
