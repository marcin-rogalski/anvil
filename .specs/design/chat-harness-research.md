# Chat harness research

How agent harnesses drew their chat on 2026-12-08, and what Anvil's chat takes from them.
Epic 24 builds to the direction at the foot of this page. Products rename and redesign often;
the sources are the record, this page is a digest of them.

Renamed this year: Cursor became Grok Build on 2026-11-30 ([forum][gbf]); Windsurf became
Devin Desktop, and Cascade gave way to Devin Local ([changelog][dv]).

## What each harness draws

| Area      | Shared by most                                                                                                      | Where they differ                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Stream    | Tool calls fold into one-line rows, finished steps group ("Completed N steps"); thinking shows as "Thought for 12s" | Claude Code's Focus view hides tools and thinking behind rows ([vs-code][ccv]); Warp keeps a diff open only while it awaits approval    |
| Approvals | A few named levels plus per-tool "always allow" rules scoped to session, project or user; deny wins                 | A model-screened middle level is arriving: Claude Code Auto, Codex Auto-review ([codex][cxar]), Copilot Assisted ([vscode][vcap])       |
| Context   | `@` mentions, images, a meter or ring with a per-category breakdown, `/compact` and auto-compaction                 | Visible and manual (Claude Code, Zed ([zed][zap]), Cline) against gathered by the agent (Cursor's direction): auditable against terse   |
| Sessions  | A persistent list with status, search, rename, archive, fork; AI titles from the first message                      | Worktree per session by default (Codex, Cursor) or opt-in (Claude Code desktop, Zed, Copilot); board views (Cline Kanban, Devin)        |
| Composer  | Model picker, mode toggle, `/` commands, attachments, stop                                                          | Send while running: queue by default (Claude Code, Cursor) or steer by default (Copilot, Devin); Zed and Copilot offer both in one menu |
| Undo      | Fork, rewind code and rewind chat are separate actions                                                              | Claude Code ([vs-code][ccv]) and Cline ([checkpoints][clcp]) rewind files and the conversation apart                                    |

Notable single features: Claude Code's agent map of subagents and its plan opened as a document
for inline comments; Codex's review pane with per-hunk staging ([review][cxrev]); Zed's
"Context Compacted" entry that expands in the stream; Cline's context bar with input and output
tokens; Copilot listing other harnesses' sessions in its own list ([sessions][vcs]).

## What Anvil takes

Anvil is not a code editor: it has no working tree to rewind, no worktrees to isolate, no diff
to stage. What it has that none of them do is the log: every turn is facts under one trace, so
the waterfall already shows what a harness's "verbose view" tries to.

- **The stream folds.** Thinking and each capability call are one row, expanded on click; a
  turn's row links to its waterfall, which is the full record.
- **Sessions are a list with status**: working, needs input, finished unread. Search, rename,
  archive, fork from any message. A title comes from the first prompt.
- **Context is visible.** A meter by the composer appears past half the window; opening it lists
  the layers the context builder planned, each with its tokens. Compaction is an entry in the
  stream that expands to the summary it wrote. `@` attaches a flow, a fact or a file.
- **Send while running queues**; a queued prompt can be edited or removed before it goes.
  Steering waits for tool use, where a turn has steps to steer between.
- **Approvals stay the gate's** (`docs/mcp.md`): a gated call shows in the stream as the gate's
  own prompt, not a chat-only copy.
- **Not taken:** worktrees, file checkpoints, diff review, cloud sync. Nothing in Anvil has a
  working tree for them to act on.

[gbf]: https://forum.cursor.com/t/cursor-is-now-grok-build/179623
[dv]: https://docs.devin.ai/desktop/changelog
[ccv]: https://code.claude.com/docs/en/vs-code
[cxar]: https://learn.chatgpt.com/docs/sandboxing/auto-review.md
[vcap]: https://code.visualstudio.com/docs/agents/run/approvals
[zap]: https://zed.dev/docs/ai/agent-panel
[clcp]: https://docs.cline.bot/core-workflows/checkpoints.md
[cxrev]: https://learn.chatgpt.com/docs/code-review.md
[vcs]: https://code.visualstudio.com/docs/agents/run/sessions/manage-sessions
