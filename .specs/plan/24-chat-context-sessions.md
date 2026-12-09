# Epic 24 — Chat, context and sessions

**Phase**: F product
**Depends on**: 06, 07, 09, 15, 16, 20, 23
**Delivers**: a conversation with a local model, as four extensions wired by flows. `chat-ui`
is the surface and its port: show capabilities a flow calls, facts it records for flows to
react to. `sessions` holds every conversation as facts: listed, renamed, pinned, archived,
forked and resumed after a restart. `context` decides what the model sees: the plan, the
meter, the layers and compaction. `provider` streams a local stub model; `omlx-provider`
replaces it when its own e2e passes. Flows are the composition root — they wire the ports
together and nothing above the core knows the others.

## Starting point

Epic 18 shipped a chat stack, and the owner dropped it on 2026-12-08. The owner's answer,
given the same day: it failed on the UI and the UX, and the omlx provider was failing — not on
the architecture. The provider pattern in `docs/capabilities.md` survives and is reused. Two
consequences shape this epic: the canvas page is accepted before any view is built, and the
provider is proven against a local stub before omlx is restored.

The owner settled the architecture on 2026-12-09: four extensions, `chat` dropped, flows as
the composition root, `chat-ui` owning its own port and knowing no other extension.

## The shape

```
 chat-ui (surface + port)          sessions                      context
 ├─ view: stream, composer         ├─ facts: session.*           ├─ capability: context.build
 ├─ capabilities: chat-ui.show*    ├─ capability: sessions.list,  ├─ capability: context.describe
 ├─ facts: chat-ui.*               │   sessions.getHistory,       ├─ fact: context.compacted
 └─ shipped flows: chat.*          │   sessions.fork              └─ meter, layers, attachments
                                   └─ session list

 flows (the composition root, shipped by chat-ui):
 chat.sessions  chat-ui.opened → sessions.list → chat-ui.showSessions
 chat.open      chat-ui.sessionSelected → sessions.getHistory → chat-ui.showConversation
 chat.prompt    chat-ui.promptSubmitted → sessions.start → sessions.getHistory →
                context.build → provider.chat → sessions.recordReplyOutcome →
                sessions.getHistory → chat-ui.showConversation (the re-feeds)
 chat.stop      chat-ui.stopRequested → provider.stop → sessions.recordReplyOutcome
 chat.context   chat-ui.sessionSelected → context.describe → chat-ui.showContext
 chat.compact   chat-ui.compactRequested → context.compact → sessions.getHistory → showConversation
 chat.pin       chat-ui.pinToggled (pinned) → sessions.pin → the list re-fed
 chat.unpin     chat-ui.pinToggled (unpinned) → sessions.unpin → the list re-fed
```

- **`chat-ui` owns its port.** Four `chat-ui.show*` capabilities feed the open views over
  the view feed (ADR-0017). Eight `chat-ui.*` facts record what the person does. The
  extension names no other extension; a flow wires its port to whatever answers.
- **Flows are the composition root.** `chat` is not an extension. The flow documents ship
  with `chat-ui` as `contributions.flows`; each step is a node, so the waterfall shows the
  whole turn, and swapping `sessions` or `context` for another extension changes no code,
  only which capability answers.
- **Sessions are facts.** `session.started`, `session.renamed`, `session.pinned`,
  `session.unpinned`, `session.archived` and `session.forked` sit in the log; the list and
  the history are projections. A restart replays them; nothing else stores a conversation.
- **Context is a capability with a face.** `context.build` plans the prompt to fit the
  selected model's window. `context.describe` answers the same plan without sending it.
  Compaction is a turn of its own whose summary lands as `context.compacted`.
- **The view feed carries data to the views.** A flow calls `chat-ui.showConversation` with
  the history; `chat-ui` feeds it to the open views. Nothing is logged for the feed itself.
  A view that has just opened records `chat-ui.opened` and a flow re-feeds it.

## Decisions taken

1. **How one surface shows views from three extensions.** Slots are dropped. `chat-ui`
   draws everything and owns its own port; a flow feeds it from any source. Replacing
   `sessions` or `context` changes no code in `chat-ui`, only which capability the flow
   calls. The view feed (ADR-0017) is the channel.

2. **Where the turn runs.** A flow, shipped by `chat-ui`. No tool use in this epic; an
   agent loop that calls capabilities as tools needs `CallContext` to invoke another
   capability, which is its own ADR and its own epic.

3. **Where sessions live.** Facts, as above. A store owned by the extension would be a
   second source of truth beside the log, which the architecture refuses.

## Tasks

- [x] owner interview: what failed in epic 18's chat — answered 2026-12-08: the UI and the
      UX, and the omlx provider; recorded in Starting point
- [x] canvas page: the chat surface drawn on the design canvas — accepted 2026-12-09: the
      conversation fills the surface under floating panels, the work between turns folds to
      one row, and sessions list in quiet rows, pinned first, then by day
- [x] chat-ui: the chat as its own extension with its own port — show capabilities fed to
      the views over the view feed (ADR-0017), and `chat-ui.*` facts for what the person
      does; the canvas page draws the same components
- [x] ADR: a conversation is facts; fork and resume replay them — ADR-0018
- [x] sessions: the facts and their projections; `sessions.list`, `sessions.getHistory`,
      `sessions.fork`, `sessions.pin`, `sessions.unpin`; the session list fed through
      `chat-ui.showSessions` with status, search, rename, pin, archive, and a title from
      the first prompt — the folds live in the capabilities: an extension cannot register a
      core projection. Rename and archive ship as capabilities; the view rows do not expose
      them yet (follow-up)
- [x] context: `context.build` and `context.describe`; `@` attachments for a flow, a fact
      or a file; the meter past half the window and the layers panel; `/compact` and
      compaction when the plan no longer fits — the meter, the layers panel and compaction
      ship; `@` attachments and compaction when the plan no longer fits are deferred
      (follow-up); the attachments layer is declared and empty
- [x] provider: the turn proven against a local stub provider first; `omlx-provider`
      restored only when its own e2e passes, since the owner reports it was failing — the
      stub streams, stops and records; omlx stays deferred until its own e2e passes
- [x] flows: `chat.*` shipped by `chat-ui`, wiring the port to sessions, context and
      provider; live streaming, Stop, queued prompts, failed and stopped turns; each turn
      links to its waterfall — streaming, Stop, stopped turns, pin, compaction and the
      post-turn re-feed ship; queued prompts, the retry flow, the waterfall link and
      automatic failed-turn recording are deferred (follow-up)
- [x] MCP parity: sessions listed and a prompt sent over MCP, through the same capabilities
- [x] tests: unit for every part; the e2e journey starts a session, streams a reply, stops
      one, forks, compacts and finds it all again after a restart — against the stub provider
- [x] docs: glossary (Session, Turn, ContextPlan), `docs/ui-shell.md`,
      `docs/capabilities.md`, and the changelog

## Audit fixes

The audit after the merge to `main` found the turn broken at its core. Each fix ships with a
test that fails without it.

- [x] each reply folds onto its own exchange by `exchangeId`; prompts that overlap keep their
      replies, and a reply whose exchange the history never saw is left out
- [x] live streaming and Stop: `provider.startReply` answers the stream id while the reply
      speaks, `provider.awaitReply` answers the outcome, and `chat.stop` only cancels; Stop
      targets the running exchange, never the previous turn's stream
- [x] the session list re-feeds on every `session.*` fact (`chat.sessionsChanged`), and the
      meter after every turn and every compaction
- [x] compaction replaces the exchanges before it, in the messages and the meter; a second
      compaction counts only the exchanges since the first; `context` takes the history from
      `sessions.getHistory` instead of folding the log a second time
- [x] forks are listed under their own title or their parent's, and a fork that names no
      fork point is cut where it was made
- [x] tests that check what they claim: the journey proves the reply grows while it streams,
      Stop lands on the running exchange with a strict prefix, the fork excludes later turns,
      and compaction lowers the meter
- [x] minor: a prompt without text titles its session Untitled; pinning does not bump the
      update time; an empty reply counts zero tokens in the plan and the meter alike

Deferred to the chat follow-ups epic: a turn cut off by quitting stays working after a
restart, because telling a dead turn from a live one needs a fact recorded at start-up.

## Acceptance

- A conversation with a local model streams live, stops on demand, and is whole after a
  restart.
- Replacing `sessions` or `context` with another extension that answers the same
  capabilities needs no change to `chat-ui` or its flows.
- The meter and the layers panel show the plan the model is sent, token for token.
- The surface matches the canvas page, in every theme.
- `make verify` green; no test reaches a model or the network.

## Out of scope

- Tool use and approvals inside the chat: an epic of its own, after the ADR on a capability
  calling another through the gate.
- Worktrees, file checkpoints and diff review: Anvil has no working tree for them.
- More than one provider; cloud sync of sessions.
- Namespace canvas (one namespace as one canvas with several start cards): epic 25.
- Code node in the flow designer: its own epic.
