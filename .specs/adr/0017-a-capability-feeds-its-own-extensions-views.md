# 17. A capability feeds its own extension's views

- Date: 2026-12-09
- Status: Accepted

## Context

Epic 24 builds the chat as separate extensions wired by flows. The chat UI owns one port:
capabilities such as `chat-ui.showConversation` that a flow calls with data to show, and
facts such as `chat-ui.promptSubmitted` that the UI records for flows to react to. The UI
knows no other extension, so a flow can feed it from any source.

A capability runs in the main process and a view runs in the renderer. Until now a view
could only read facts and invoke capabilities itself. Nothing let a capability that a flow
called put data in front of a view.

## Decision

The call context gains `ctx.feedViews({ key, data })`. The gate stamps the capability's
extension id and broadcasts the update as a signal; the shell forwards it to the renderer
as a `views.fed` event. A view reads the latest data for a key with
`useViewFeed(extensionId, key, schema)` from `@anvil/sdk/react`, parsed with its own schema.

A feed is a signal, never a fact: nothing reaches the log. A capability can only feed its
own extension's views, because the stamp comes from the gate, not from the caller. A
capability outside any extension fails when it tries to feed.

A view that has just opened holds nothing. It records a fact of its own, such as
`chat-ui.opened`, and a flow answers by calling the show capabilities again.

## Consequences

- A UI extension's port is its show capabilities and its facts. Any flow can drive it, and
  an MCP agent can drive it through `capabilities.invoke` and `events.emit`.
- A view sees only the feeds that arrive while it is open. The data it shows lives in the
  log or with the extensions that own it, and a flow rebuilds it on open.
- The renderer filters feeds by extension id; the stamp makes that filter trustworthy.

## Alternatives considered

- **Facts as UI state.** The show capabilities would record facts such as
  `chat-ui.conversationShown`, and the view would fold them with `useFacts`. It needs no new
  channel. It lost because every view refresh would write a copy of data the log already
  holds, so the log would carry two truths for one conversation.
- **Request and reply over `flows.run`.** The view would run a flow and read its output.
  It lost because `flows.run` returns only a status, and a flow pushed by a later event,
  such as a streamed reply, has no request to answer.
