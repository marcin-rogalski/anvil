# Chat extensions

The chat is built as four extensions wired by flows. Each extension owns its own port and
knows no other extension.

## The extensions

### chat-ui

The chat UI owns its port: four `chat-ui.show*` capabilities a flow calls, and eight
`chat-ui.*` facts for what the person does. The view feeds from the capabilities and records
the facts. It knows no other extension.

Capabilities:

- `chat-ui.showSessions` — feeds the session list
- `chat-ui.showConversation` — feeds the conversation
- `chat-ui.showReply` — feeds a reply as it streams
- `chat-ui.showContext` — feeds the context panel

Facts:

- `chat-ui.opened` — the view opened and holds nothing yet
- `chat-ui.promptSubmitted` — the person sent a prompt
- `chat-ui.stopRequested` — the person asked to stop
- `chat-ui.sessionSelected` — the person opened a session
- `chat-ui.pinToggled` — the person pinned or unpinned a session
- `chat-ui.retryRequested` — the person asked to retry
- `chat-ui.compactRequested` — the person asked to compact
- `chat-ui.queuedPromptRemoved` — the person removed a queued prompt

### sessions

The sessions extension owns the session facts. The capabilities fold the facts into the list
and the history.

Capabilities:

- `sessions.start` — opens a session and records its first prompt, from the trigger fact
- `sessions.list` — lists the sessions, pinned first then newest
- `sessions.getHistory` — returns the history for one session, a fork carrying its parent's
- `sessions.rename` — gives a session a new title
- `sessions.archive` — takes a session out of the list
- `sessions.fork` — forks a session at a fact
- `sessions.pin` — pins a session
- `sessions.unpin` — unpins a session
- `sessions.recordReplyOutcome` — records how a reply ended: done, stopped, or failed

A capability in a flow's first node has no inbound edge, so `sessions.start`,
`sessions.getHistory`, `sessions.pin` and `sessions.unpin` read the session id from the
run's trigger fact when the input names none.

Fact types:

- `session.started`, `session.renamed`, `session.pinned`, `session.unpinned`,
  `session.archived`, `session.forked`
- `session.prompt.submitted`, `session.reply.completed`, `session.reply.failed`,
  `session.reply.stopped`

### context

The context extension builds and describes the context plan.

Capabilities:

- `context.build` — plans the messages the model receives and their token estimate
- `context.describe` — answers the same plan without sending it: layers, meter, attachments
- `context.compact` — replaces the turns before a summary with that summary

The estimate is four characters to a token, shared by the meter and the plan, so what the
panel shows and what the provider receives are the same numbers.

Fact types:

- `context.compacted` — the context was compacted

### provider

The provider extension sends completion requests to the model. It ships as a local stub that
streams its reply in words; omlx replaces this module when its own e2e passes.

Capabilities:

- `provider.chat` — streams the reply over a stream and returns its id
- `provider.stop` — ends a running stream early and keeps the partial text

## The flows

Flows are the composition root. They wire the extensions together without any of them knowing
the others.

### chat.sessions

Trigger: `chat-ui.opened`
Nodes: `sessions.list` → `chat-ui.showSessions`

### chat.open

Trigger: `chat-ui.sessionSelected`
Nodes: `sessions.getHistory` → `chat-ui.showConversation`

### chat.prompt

Trigger: `chat-ui.promptSubmitted`
Nodes: `sessions.start` → `sessions.getHistory` → `context.build` → `provider.chat` →
`sessions.recordReplyOutcome`, with the conversation and the session list re-fed before the
provider speaks, so the exchange shows as working while the reply streams, and the completed
exchange fed again once the outcome is recorded.

### chat.stop

Trigger: `chat-ui.stopRequested`
Nodes: `provider.stop` → `sessions.recordReplyOutcome` (state stopped)

### chat.context

Trigger: `chat-ui.sessionSelected`
Nodes: `context.describe` → `chat-ui.showContext`

### chat.compact

Trigger: `chat-ui.compactRequested`
Nodes: `context.compact` → `sessions.getHistory` → `chat-ui.showConversation`

### chat.pin and chat.unpin

Triggers: `chat-ui.pinToggled`, filtered on `isPinned`
Nodes: `sessions.pin` or `sessions.unpin`, then the session list re-fed

## The view feed

The view feed (ADR-0017) is the channel. A capability calls `ctx.feedViews({ key, data })`,
the gate stamps the extension id, and the shell forwards it as `views.fed`. The view reads
it with `useViewFeed(extensionId, key, schema)`.

The feed is a signal, never a fact: nothing reaches the log. A view sees only the feeds that
arrive while it is open. A view that has just opened records a fact of its own, and a flow
answers it.
