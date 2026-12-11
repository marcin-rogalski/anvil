# Chat extensions

The chat is built as five extensions wired by flows. Each extension owns its own port and
knows no other extension; the flows that wire them ship in the chat engine.

## The extensions

### chat-ui

The chat UI owns its port: five `chat-ui.show*` capabilities a flow calls, the
`chat-ui.replayPrompt` and `chat-ui.submitQueuedPrompt` capabilities the retry and drain
flows drive, and twelve `chat-ui.*` facts for what the person does. The view feeds from the
capabilities and records the facts. It runs nothing — the engine runs the turn (ADR-0024).

Capabilities:

- `chat-ui.showSessions` — feeds the session list
- `chat-ui.showConversation` — feeds the conversation
- `chat-ui.showReply` — feeds a reply and its reasoning as they stream
- `chat-ui.showContext` — feeds the context panel
- `chat-ui.showModels` — feeds the models the provider serves, with their context sizes
- `chat-ui.replayPrompt` — records a failed exchange's prompt again, so the flow replays
  the turn on the session's model; while a later turn still works the replay joins the
  queue instead of racing it
- `chat-ui.submitQueuedPrompt` — records the queued prompt the drain popped, so the flow
  runs the turn; an empty queue records nothing

Facts:

- `chat-ui.opened` — the view opened and holds nothing yet
- `chat-ui.promptSubmitted` — the person sent a prompt
- `chat-ui.promptQueued` — the person sent a prompt while the session works; it waits
- `chat-ui.stopRequested` — the person asked to stop
- `chat-ui.sessionSelected` — the person opened a session
- `chat-ui.pinToggled` — the person pinned or unpinned a session
- `chat-ui.renameRequested` — the person renamed a session
- `chat-ui.archiveRequested` — the person archived a session
- `chat-ui.retryRequested` — the person asked to retry
- `chat-ui.compactRequested` — the person asked to compact
- `chat-ui.queuedPromptRemoved` — the person removed a queued prompt
- `chat-ui.modelSelected` — the person chose the model the session runs on

### sessions

The sessions extension owns the session facts. The capabilities fold the facts into the list
and the history.

Capabilities:

- `sessions.start` — opens a session and records its first prompt, from the trigger fact
- `sessions.list` — lists the sessions, forks included, pinned first then newest
- `sessions.getHistory` — returns the history for one session, a fork carrying its parent's
- `sessions.enqueue` — records a prompt waiting for the session, for the queue the composer
  shows
- `sessions.unqueue` — removes a prompt from the session queue
- `sessions.dequeue` — pops the head of the queue and records it leaving, answering the
  prompt it held
- `sessions.selectModel` — records the model a session runs on, with its context size
- `sessions.rename` — gives a session a new title
- `sessions.archive` — takes a session out of the list
- `sessions.fork` — forks a session at a fact, or where the fork is made when it names none
- `sessions.pin` — pins a session
- `sessions.unpin` — unpins a session
- `sessions.recordReplyOutcome` — records how a reply ended: done, carrying the reasoning
  it thought, stopped, or failed
- `sessions.recordInterruptedTurns` — records a failed reply for every exchange the log
  left without one, at start-up: a run dies with its process

The history pairs each reply with its exchange by `exchangeId`, so prompts that overlap
keep their own replies, and a reply whose exchange the history never saw is left out. A fork
carries its parent's facts up to the fork point, and the replies of the exchanges it carries,
even when they land after the fork. Pinning moves a session to the top without changing
when it was last updated.

The history also answers the model the session runs on and its context size: the last
selection the log carries, whether the prompt brought it or the picker recorded it.

And the queue: the prompts recorded while the session works, in the order they arrived,
minus the ones removed or drained. The queue is the session's own live state, so a fork
starts with an empty one.

A capability in a flow's first node has no inbound edge, so `sessions.start`,
`sessions.getHistory`, `sessions.enqueue`, `sessions.unqueue`, `sessions.dequeue`,
`sessions.rename`, `sessions.archive`, `sessions.pin`, `sessions.unpin` and
`sessions.selectModel` read the session id from the run's trigger fact when the input names
none; `sessions.rename` reads the new title the same way, `sessions.selectModel` the model
and the context size, `sessions.enqueue` the prompt, and `sessions.unqueue` the queued
prompt id.

Fact types:

- `session.started`, `session.renamed`, `session.pinned`, `session.unpinned`,
  `session.archived`, `session.forked`, `session.modelSelected`
- `session.prompt.submitted`, `session.prompt.queued`, `session.prompt.unqueued`,
  `session.reply.completed`, `session.reply.failed`, `session.reply.stopped`

### context

The context extension builds and describes the context plan, holds the tool directory, and
puts one line of the current time on the persona, so a turn answers "now" without a tool
call. The plan capabilities read no facts: every one takes the history `sessions.getHistory`
answers, so there is one fold of a session, and a fork plans the same history it shows.

Capabilities:

- `context.build` — plans the messages the named model receives and their token estimate,
  and compacts the session when the plan no longer fits its window
- `context.describe` — answers the same plan without sending it: layers, meter, attachments
- `context.planCompaction` — decides which exchanges a compaction folds, writes the prompt
  that asks the model to summarise them, and names the model to ask: the session's when the
  flow gives one, the extension's own when not — with the mechanical summary as the floor
- `context.commitCompaction` — records a compaction the model summarised as a
  `context.compacted` fact
- `context.registerTool` — registers a tool under the calling extension: the definition,
  the action and the trust class. One owner holds each name, and a second owner is refused
- `context.registerDeclaredTools` — registers the tools an `extension.loaded` fact
  declares, and only from a core-emitted one
- `context.backfillDeclaredTools` — catches the directory up from the log on every loaded
  fact: the latest fact per extension decides, and facts older than the last `app.started`
  belong to a dead process and never enter
- `context.withdrawTool` — withdraws one tool, and only for its owner
- `context.withdrawOwnerTools` — withdraws every tool an `extension.disabled` or
  `extension.revoked` fact named
- `context.listToolDefinitions` — answers the OpenAI-shaped definitions the plan carries
- `context.executeTool` — routes one call through the directory: a free tool runs through
  its action, a gated one proposes an approval and answers pending; a resume runs only
  what the decision fact proves

A compaction replaces every exchange before it: the plan sends its summary and the
exchanges after it, so the meter drops when a session is compacted.

The summary is the model's, not a mechanical join of prompts. The flow plans the fold,
asks `provider.summarise` to write the summary, and hands it to the compaction; on both
triggers — overflow and the person asking — the model writes what replaces the turns. The
mechanical summary is the floor: when the model answers nothing, the compaction still
lands with it, so a turn is never lost to a failed summary.

When the plan `context.build` plans no longer fits the window it compacts first: the turns
before the one in flight become one summary, and that turn is kept so the model still sees
the question it must answer. The compaction is recorded as the same `context.compacted`
fact a manual one is, so it shows as an entry in the stream, and an auto-compaction names
the exchange it keeps: the history places the marker before it, so later plans still carry
the kept turn.

Build and describe measure against the model the flow names — the session's, from the
history — and fall back to the extension's own model and window when none is named.

The estimate is four characters to a token, shared by the meter and the plan, so what the
panel shows and what the provider receives are the same numbers.

The directory is the context extension's (ADR-0024): sources register explicitly — a
manifest declaration at load, or a discovery at runtime — and there is no automatic pickup.
`context.build` carries the definitions into the plan, so the two cannot drift. The four
directory flows keep it honest: declarations enter from the loaded fact, the catch-up reads
the log through the last `app.started`, and a disabled or revoked extension withdraws by
owner.

Fact types:

- `context.compacted` — the context was compacted

### provider

The provider extension sends completion requests to the model. It ships as `omlx.provider`,
which speaks oMLX's OpenAI-shaped chat completions API and reads the server's base URL from
its setting (`baseUrl`, default `http://127.0.0.1:8099`).

Capabilities:

- `provider.listModels` — lists the models oMLX serves that can chat, with their context
  sizes; embedding and audio models stay out
- `provider.startReply` — opens the reply stream and the reasoning stream and answers both
  ids at once; the reply keeps streaming after it returns
- `provider.awaitReply` — waits for the stream to end and answers its text, the reasoning
  it thought, and how it ended: completed, stopped with the words spoken before the stop,
  or failed
- `provider.summarise` — asks the model for one short piece of text in a single
  non-streaming call, the compaction summary; an empty prompt asks nothing and answers
  empty, and a failed call answers empty so the compaction falls back to its mechanical
  summary rather than failing the turn
- `provider.stop` — ends a running stream early; the turn's `provider.awaitReply` answers
  the partial text

### chat-engine

The chat engine runs the turn (ADR-0024). It ships the `chat.*` flows — the composition
root of the chat — and the two capabilities the tool loop drives.

Capabilities:

- `chat.engine.runToolCalls` — runs the calls a reply ended with through the context
  directory, one call at a time, and answers each with its result; a call the directory
  made pending stays pending until a decision resumes it
- `chat.engine.resumeToolCall` — runs the frozen call a decision proves: the decision fact
  carries the frozen coordinates, and the engine calls the directory with them, so a resume
  runs nothing but what was decided

The engine imports nothing of the other extensions: its flows name their capabilities by
id, which is the composition root, and the log carries everything else.

## The flows

Flows are the composition root. They wire the extensions together without any of them knowing
the others; the `chat.*` flows ship in the chat engine, and chat-ui ships none.

### chat.sessions

Trigger: `chat-ui.opened`
Nodes: `sessions.list` → `chat-ui.showSessions`

### chat.sessionsChanged

Trigger: any `session.*` fact
Nodes: `sessions.list` → `chat-ui.showSessions`

Every fact that changes a session re-feeds the list, whichever flow or MCP client recorded
it, so no other flow re-feeds the list itself.

### chat.recoverTurns

Trigger: `app.started`
Nodes: `sessions.recordInterruptedTurns`

The shell records `app.started` once per process, after the extension flows are active. The
turns the dead process left open end as failed with the reason "interrupted by quitting",
and the list stops showing them as working.

### chat.open

Trigger: `chat-ui.sessionSelected`
Nodes: `sessions.getHistory` → `chat-ui.showConversation`

### chat.prompt

Trigger: `chat-ui.promptSubmitted`
Nodes: `sessions.start` → `sessions.getHistory` → `chat-ui.showConversation` →
`context.planCompaction` → `provider.summarise` → `context.build` →
`context.listToolDefinitions` → `provider.startReply` → `chat-ui.showReply` →
`provider.awaitReply` → `sessions.recordReplyOutcome` → `sessions.getHistory` →
`chat-ui.showConversation` → `context.describe` → `chat-ui.showContext`.

The view gets the stream id while the reply is still speaking, so it shows the reply as it
grows and Stop targets the running turn. The outcome comes from `provider.awaitReply`, so the
turn records completed or stopped itself, and the meter follows every turn. The reasoning the
model thought rides a second stream — folded to one row in the view until it is opened — and
lands with the completed reply. The reply's markdown renders as it streams: `MarkdownText`
from `@anvil/ui` draws the model's formatting as a document, and its links open in the
browser, never the app's own page. The plan and its compaction are measured against the model
the history names, so the picked model's window governs the turn.

`context.planCompaction` and `provider.summarise` run ahead of `context.build` on every
turn: the plan answers an empty prompt while the session fits, and the summarise call asks
the model nothing, so the common turn pays only a cheap plan. The plan also names the model
that writes the summary — the model the history names, or the extension's own when none is
— so the summary and the reply come from one model. When the plan does overflow, the summary
the model wrote is what `context.build` folds the older turns with.

### chat.toolRound

Trigger: `session.toolCalls`
Nodes: `chat.engine.runToolCalls` → `sessions.appendToolResults` → `sessions.getHistory` →
`chat-ui.showConversation`

The reply ended with calls: the engine runs each through the directory and the results
append under them. A call the directory made pending waits on a human and lands nowhere
until a decision resumes it.

### chat.continueTurn

Trigger: `session.toolRoundComplete`
Nodes: `sessions.getHistory` → `context.listToolDefinitions` → `context.planCompaction` →
`provider.summarise` → `context.build` → `provider.startReply` → `chat-ui.showReply` →
`provider.awaitReply` → `sessions.recordReplyOutcome` → `sessions.getHistory` →
`chat-ui.showConversation` → `context.describe` → `chat-ui.showContext`

When every call of the round has its result, the conversation goes back to the model — the
same tail `chat.prompt` runs, definitions included. A reply that ends with calls again
opens the next round; the model decides when to stop.

### chat.resumeApprovedCall, chat.resumeRejectedCall and chat.resumeExpiredCall

Triggers: `approval.approved`, `approval.rejected` and `approval.expired`, each filtered to
`context.executeTool` operations
Nodes: `chat.engine.resumeToolCall` → `sessions.appendToolResults` → `sessions.getHistory` →
`chat-ui.showConversation`

The decision resumes the call: an approved call runs through its frozen proof, a refusal or
an expiry answers a failed result with its reason, and the result appends like any other.

### chat.stop

Trigger: `chat-ui.stopRequested`
Nodes: `provider.stop`. The running `chat.prompt` turn records the stopped reply.

### chat.retry

Trigger: `chat-ui.retryRequested`
Nodes: `sessions.getHistory` → `chat-ui.replayPrompt`

The history carries the failed exchange's prompt and the session's model to the replay, and
the prompt it records again re-triggers `chat.prompt`: the replayed turn runs as a new
exchange on the same model, and the failed one stays in the log. A replay while a later
turn still works joins the queue instead, so the retry never runs a second turn beside the
one in flight.

### chat.enqueue

Trigger: `chat-ui.promptQueued`
Nodes: `sessions.enqueue` → `sessions.getHistory` → `chat-ui.showConversation`

A prompt sent while the session works waits in the queue, and the re-feed shows the row
above the composer. The queued prompt carries the model its turn will run on.

### chat.unqueue

Trigger: `chat-ui.queuedPromptRemoved`
Nodes: `sessions.unqueue` → `sessions.getHistory` → `chat-ui.showConversation`

The removed prompt leaves the queue before it can run.

### chat.drain

Trigger: any `session.reply.*` fact
Nodes: `sessions.dequeue` → `chat-ui.submitQueuedPrompt`

Every turn's end drains the queue: the dequeue pops the head and records it leaving, and
the prompt `chat-ui.submitQueuedPrompt` records again re-triggers `chat.prompt`, so the
queued turns run in order on the model they waited on. An empty queue answers nothing. A
stopped reply and the recovery's failure facts end turns too, so stopping a turn hands the
queue to the next prompt, and the prompts a quit left queued run after the recovery.

### chat.drainQueued

Trigger: `session.prompt.queued`
Nodes: `sessions.dequeue` → `chat-ui.submitQueuedPrompt`

A prompt queued into an idle session runs at once: the dequeue answers the prompt the moment
it is recorded. A prompt queued while the session works waits — the dequeue answers the
session alone while an exchange is open — and `chat.drain` runs it when the turn ends.

### chat.context

Trigger: `chat-ui.sessionSelected`
Nodes: `sessions.getHistory` → `context.describe` → `chat-ui.showContext`

### chat.compact

Trigger: `chat-ui.compactRequested`
Nodes: `sessions.getHistory` → `context.planCompaction` → `provider.summarise` →
`context.commitCompaction` → `sessions.getHistory` → `chat-ui.showConversation` →
`context.describe` → `chat-ui.showContext`

The plan decides the fold and writes the prompt, `provider.summarise` has the model write
the summary, and `context.commitCompaction` records it. An empty prompt — nothing to
compact — asks the model nothing and commits nothing.

### chat.pin and chat.unpin

Triggers: `chat-ui.pinToggled`, filtered on `isPinned`
Nodes: `sessions.pin` or `sessions.unpin`; `chat.sessionsChanged` re-feeds the list

### chat.rename and chat.archive

Triggers: `chat-ui.renameRequested`, `chat-ui.archiveRequested`
Nodes: `sessions.rename` or `sessions.archive`; `chat.sessionsChanged` re-feeds the list

### chat.models

Trigger: `chat-ui.opened`
Nodes: `provider.listModels` → `chat-ui.showModels`

### chat.modelSelected

Trigger: `chat-ui.modelSelected`
Nodes: `sessions.selectModel` → `sessions.getHistory` → `context.describe` →
`chat-ui.showContext`

The pick of a session that does not exist yet travels with its first prompt instead, so
`sessions.start` folds it into the session the same way.

## The tool loop

ADR-0024: the loop iterates through facts, not inside one flow run — one model call is one
run, and the turn records the exchange and re-sends itself when its calls are answered.

1. The provider reports the model's tool calls as the reply's terminal outcome:
   `provider.awaitReply` answers state `toolCalls` with the calls, fragments reassembled.
2. The turn's recorder (`sessions.recordReplyOutcome`) lands the exchange as
   `session.toolCalls` — the words spoken and the calls — without closing it; the session
   keeps working and the queue waits.
3. `chat.toolRound` routes the calls through the directory and appends the results.
4. When every call of the round has its result, `session.toolRoundComplete` fires and
   `chat.continueTurn` re-sends the conversation. A reply that ends with calls again opens
   the next round.
5. A decision resumes a pending call through the three resume flows above. The decision
   facts carry the frozen payload, so the resume reads nothing but the fact and the log
   audits what was decided.

The session holds the thread: an exchange's hops — the words, the calls, the results under
them. `context.build` renders a hop as the assistant message with its calls and the tool
results beneath, a refusal reason reading as the tool message the model reads, and skips a
hop whose calls are not all answered, because the API refuses a call without its result.
The view folds the tool path to one row between the exchange's prompts and replies,
labelled while it works or with the calls it used; opening it shows the waiting calls,
the result text, or the refusal reason — while the Approvals section stays the global queue.

One rough edge: a turn interrupted by quitting ends as interrupted, and a decision that
arrives after the restart lands in the log but its exchange no longer re-sends.

## The view feed

The view feed (ADR-0017) is the channel. A capability calls `ctx.feedViews({ key, data })`,
the gate stamps the extension id, and the shell forwards it as `views.fed`. The view reads
it with `useViewFeed(extensionId, key, schema)`.

The feed is a signal, never a fact: nothing reaches the log. A view sees only the feeds that
arrive while it is open. A view that has just opened records a fact of its own, and a flow
answers it.
