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

- `sessions.list` — lists the sessions
- `sessions.getHistory` — returns the history for one session
- `sessions.fork` — forks a session at a fact
- `sessions.pin` — pins a session
- `sessions.unpin` — unpins a session

Fact types:

- `session.started`, `session.renamed`, `session.pinned`, `session.unpinned`,
  `session.archived`, `session.forked`
- `session.prompt.submitted`, `session.reply.completed`, `session.reply.failed`,
  `session.reply.stopped`

### context

The context extension builds and describes the context plan.

Capabilities:

- `context.build` — builds the context plan for the model
- `context.describe` — describes the context plan without sending it

Fact types:

- `context.compacted` — the context was compacted

### provider

The provider extension sends completion requests to the model.

Capabilities:

- `provider.chat` — sends a completion request

## The flows

Flows are the composition root. They wire the extensions together without any of them knowing
the others.

### chat.sessions

Trigger: `chat-ui.opened`
Nodes: `sessions.list` → `chat-ui.showSessions`

### chat.prompt

Trigger: `chat-ui.promptSubmitted`
Nodes: `sessions.getHistory` → `chat-ui.showConversation`

### chat.turn

Trigger: `chat-ui.promptSubmitted`
Nodes: `sessions.getHistory` → `context.build` → `provider.chat` → `chat-ui.showConversation`

### chat.context

Trigger: `chat-ui.opened`
Nodes: `context.describe` → `chat-ui.showContext`

## The view feed

The view feed (ADR-0017) is the channel. A capability calls `ctx.feedViews({ key, data })`,
the gate stamps the extension id, and the shell forwards it as `views.fed`. The view reads
it with `useViewFeed(extensionId, key, schema)`.

The feed is a signal, never a fact: nothing reaches the log. A view sees only the feeds that
arrive while it is open. A view that has just opened records a fact of its own, and a flow
answers it.
