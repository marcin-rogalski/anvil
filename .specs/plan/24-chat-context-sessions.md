# Epic 24 — Chat, context and sessions

**Phase**: F product
**Depends on**: 06, 07, 09, 15, 16, 20, 23
**Delivers**: a conversation with a local model, as three extensions and a provider. `chat` is
the surface: the stream, the composer and the turn. `sessions` holds every conversation as
facts: listed, renamed, archived, forked and resumed after a restart. `context` decides what
the model sees and shows it: a meter, the planned layers, attachments and compaction. The
direction comes from `.specs/design/chat-harness-research.md`; the canvas page drawn in the
first task is the reference, as epic 23's was.

## Starting point

Epic 18 shipped a chat stack, and the owner dropped it on 2026-12-08. The owner's answer,
given the same day: it failed on the UI and the UX, and the omlx provider was failing — not on
the architecture. The provider pattern in `docs/capabilities.md` survives and is reused. Two
consequences shape this epic: the canvas page is accepted before any view is built, and the
provider is proven against a local stub before omlx is restored.

## The shape

```
 chat (surface)                    sessions                      context
 ├─ view: stream, composer         ├─ facts: session.*           ├─ capability: context.build
 ├─ flow: chat.turn                ├─ capability: sessions.list,  ├─ capability: context.describe
 │   chat.prompt                   │   sessions.getHistory,       ├─ fact: context.compacted
 │   → sessions.getHistory         │   sessions.fork              └─ slot views: meter, layers
 │   → context.build               └─ slot view: session list
 │   → provider.chat ($input.modelRef)
 │   → chat.reply
 └─ declares slots: sidebar, composer, panel            omlx-provider (restored from epic 18)
```

- **The turn is a flow document** shipped by `chat`: each step is a node, so the waterfall
  shows the whole turn, and swapping `sessions` or `context` for another extension changes no
  code, only which capability answers.
- **Views hold no data.** The chat's screens are fed by flows invoking the other extensions'
  capabilities — history from `sessions`, the plan from `context`, the reply from the provider —
  the way the core feeds every view; direct invocation stays for the model dropdown, as the
  provider pattern sets.
- **Sessions are facts.** `session.started`, `session.renamed`, `session.pinned`,
  `session.unpinned`, `session.archived` and `session.forked` (naming the parent session and the fact it forks at) sit in the log; the list
  and the history are projections. A restart replays them; nothing else stores a conversation.
- **Context is a capability with a face.** `context.build` plans the prompt to fit the
  selected model's window (the provider pattern). `context.describe` answers the same plan
  without sending it, with tokens per layer, which is what the meter and the layers panel draw.
  Compaction is a turn of its own whose summary lands as `context.compacted`; later plans use
  the summary in place of the turns it covers.
- **Each extension draws its own part.** The session list belongs to `sessions` and the meter to
  `context`, drawn into slots `chat` declares (decision 1).

## Decisions to take

1. **How one surface shows views from three extensions.** Axes: each extension replaceable
   alone, one coherent screen, core change, the core staying free of "chat".

   | Option                                                           | Replaceable | Coherent | Core change | Core stays generic |
   | ---------------------------------------------------------------- | ----------- | -------- | ----------- | ------------------ |
   | Slots: a view declares named slots, other extensions fill them   | high        | high     | medium      | high               |
   | `chat` draws everything, reading the others through capabilities | low         | high     | none        | high               |
   | Each extension is its own surface or inspector view              | high        | low      | none        | high               |

   Recommended: slots. `chat` drawing everything means replacing `sessions` also means editing
   `chat`, which defeats splitting them. Separate surfaces lose the one screen. ADR first.

2. **Where the turn runs.** Recommended: a flow, as above, with no tool use in this epic. A
   capability cannot call another today (`CallContext` has no invoke), and an agent loop that
   calls capabilities as tools needs that, through the approval gate. That is its own ADR and its
   own epic, so this one is not blocked on it.

3. **Where sessions live.** Recommended: facts, as above. A store owned by the extension would
   be a second source of truth beside the log, which the architecture refuses.

## Tasks

- [x] owner interview: what failed in epic 18's chat — answered 2026-12-08: the UI and the UX,
      and the omlx provider; recorded in Starting point
- [x] canvas page: the chat surface drawn on the design canvas — session list, stream with
      folded thinking and calls, composer with model picker, meter and queue, the layers panel,
      a compaction entry, an error and a stopped turn — accepted 2026-12-09: the conversation
      fills the surface under floating panels, the work between turns folds to one row, and
      sessions list in quiet rows, pinned first, then by day
- [x] chat-ui: the chat as its own extension with its own port — show capabilities fed to
      the views over the view feed (ADR-0017), and `chat-ui.*` facts for what the person
      does; the canvas page draws the same components
- [ ] ADR: views that fill another extension's slots (decision 1)
- [ ] ADR: a conversation is facts; fork and resume replay them (decision 3)
- [ ] core: slots — a manifest declares them, another extension's view fills one, the shell
      renders the fillers in order; the core knows slot ids, never what they mean
- [ ] provider: the turn proven against a local stub provider first; `omlx-provider` restored
      only when its own e2e passes, since the owner reports it was failing
- [ ] sessions: the facts and their projections; `sessions.list`, `sessions.getHistory`,
      `sessions.fork`; the session list in the sidebar slot with status, search, rename, pin,
      archive, and a title from the first prompt
- [ ] context: `context.build` and `context.describe`; `@` attachments for a flow, a fact or a
      file; the meter past half the window and the layers panel; `/compact` and compaction when
      the plan no longer fits
- [ ] chat: the surface, the `chat.turn` flow, live streaming, Stop, queued prompts editable
      until sent, failed and stopped turns showing their partial text; each turn links to its
      waterfall
- [ ] MCP parity: sessions listed and a prompt sent over MCP, through the same capabilities
- [ ] tests: unit for every part; the e2e journey starts a session, streams a reply, stops
      one, forks, compacts and finds it all again after a restart — against the stub provider
- [ ] docs: glossary (Session, Turn, Slot, ContextPlan), `docs/ui-shell.md`,
      `docs/capabilities.md`, and the changelog

## Acceptance

- A conversation with a local model streams live, stops on demand, and is whole after a
  restart.
- Replacing `sessions` or `context` with another extension that answers the same capabilities
  and fills the same slots needs no change to `chat`.
- The meter and the layers panel show the plan the model is sent, token for token.
- The surface matches the canvas page, in every theme.
- `make verify` green; no test reaches a model or the network.

## Out of scope

- Tool use and approvals inside the chat: an epic of its own, after the ADR on a capability
  calling another through the gate.
- Worktrees, file checkpoints and diff review: Anvil has no working tree for them.
- More than one provider; cloud sync of sessions.
