import '../chat.css';
import { useState } from 'react';
import type { ChatSession, ConversationEntry } from '../ChatUiPort';
import { ChatSurface } from '../ChatSurface';
import { Composer } from '../Composer';
import { ContextPanel } from '../ContextPanel';
import { SessionList } from '../SessionList';
import { TraceDrawer } from '../TraceDrawer';
import { TurnStream } from '../TurnStream';
import {
  CHAT_TRACE_FACTS,
  CONTEXT_FIXTURE,
  CONVERSATION_FIXTURES,
  FIXTURE_NOW,
  LIVE_REPLY_FIXTURE,
  MODEL_FIXTURES,
  QUEUED_PROMPT_FIXTURES,
  SESSION_FIXTURES,
} from './chatFixtures';

const noop = (): void => {};

function entriesById(...ids: readonly string[]): ConversationEntry[] {
  return CONVERSATION_FIXTURES.filter((entry) => ids.includes(entry.id));
}

const UNPINNED_SESSIONS = SESSION_FIXTURES.map((session) => ({ ...session, isPinned: false }));

const STREAM_STATES: readonly {
  title: string;
  note: string;
  entries: readonly ConversationEntry[];
  isActivityOpen?: boolean;
}[] = [
  {
    title: 'An exchange',
    note: 'The prompt, one row for the work between, the reply. The row opens on click.',
    entries: entriesById('e-1'),
  },
  {
    title: 'The work, opened',
    note: 'Thinking and each capability call, one muted line apiece.',
    entries: entriesById('e-1'),
    isActivityOpen: true,
  },
  {
    title: 'Streaming',
    note: 'The row names the step in flight; the cursor marks the live tail.',
    entries: entriesById('e-4'),
  },
  {
    title: 'Context compacted',
    note: 'A thin divider between turns; it opens to the summary.',
    entries: entriesById('c-1'),
  },
  {
    title: 'Stopped',
    note: 'The partial text stays, with one muted line under it.',
    entries: entriesById('e-2'),
  },
  {
    title: 'Failed',
    note: 'The reason in place of the meta line, and Retry.',
    entries: entriesById('e-3'),
  },
];

/** The surface on the canvas: the fixtures, with selection and pins kept in local state. */
export function ChatSurfaceSample() {
  const [selectedSessionId, setSelectedSessionId] = useState<string | undefined>('s-1');
  const [sessions, setSessions] = useState<readonly ChatSession[]>(SESSION_FIXTURES);
  const [isTraceOpen, setIsTraceOpen] = useState(false);
  const togglePin = (toggled: ChatSession): void =>
    setSessions(
      sessions.map((session) =>
        session.id === toggled.id ? { ...session, isPinned: !session.isPinned } : session,
      ),
    );
  const renameSession = (renamed: ChatSession, title: string): void =>
    setSessions(
      sessions.map((session) => (session.id === renamed.id ? { ...session, title } : session)),
    );
  const archiveSession = (archived: ChatSession): void => {
    setSessions(sessions.filter((session) => session.id !== archived.id));
    if (selectedSessionId === archived.id) setSelectedSessionId(undefined);
  };
  return (
    <>
      <ChatSurface
        sessions={sessions}
        selectedSessionId={selectedSessionId}
        draft=""
        conversation={{
          sessionId: 's-1',
          entries: CONVERSATION_FIXTURES,
          queuedPrompts: QUEUED_PROMPT_FIXTURES,
        }}
        liveReply={LIVE_REPLY_FIXTURE}
        context={CONTEXT_FIXTURE}
        models={MODEL_FIXTURES}
        selectedModel={
          MODEL_FIXTURES.find((entry) => entry.model === CONTEXT_FIXTURE.model) ?? MODEL_FIXTURES[0]
        }
        now={FIXTURE_NOW}
        actions={{
          onSelectSession: setSelectedSessionId,
          onTogglePin: togglePin,
          onRenameSession: renameSession,
          onArchiveSession: archiveSession,
          onNewSession: () => setSelectedSessionId(undefined),
          onSubmitPrompt: noop,
          onStop: noop,
          onRetry: noop,
          onCompact: noop,
          onRemoveQueuedPrompt: noop,
          onViewTrace: () => setIsTraceOpen(true),
          onPromptChange: noop,
          onSelectModel: noop,
          onAttach: noop,
          onRemoveAttachment: noop,
        }}
      />
      <TraceDrawer
        facts={CHAT_TRACE_FACTS}
        isOpen={isTraceOpen}
        onClose={() => setIsTraceOpen(false)}
      />
    </>
  );
}

/** The chat's page on the design canvas: the surface, then each part on its own. */
export function ChatCanvasPage() {
  const [isContextCollapsed, setIsContextCollapsed] = useState(false);
  return (
    <div className="design-page">
      <section className="design-section" aria-label="Chat surface">
        <h2 className="design-section-title">Chat surface</h2>
        <p className="design-section-lead">
          The conversation is the surface. Sessions float on the left, the context plan on the
          right, the prompt docks at the bottom.
        </p>
        <div className="cv-surface-frame">
          <ChatSurfaceSample />
        </div>
      </section>

      <section className="design-section" aria-label="Session list">
        <h2 className="design-section-title">Session list</h2>
        <p className="design-section-lead">
          Quiet rows: the title only, an accent bar on the open session, a glyph at the far edge for
          one working or one waiting on you, a heavier title for a reply you have not read. Pinned
          sessions come first, then the rest under their day. The pin, the rename and the archive
          show on hover.
        </p>
        <div className="cv-variants">
          <div className="cv-variant">
            <h3 className="cv-variant-title">As drawn</h3>
            <p className="cv-state-note">One pinned session; the working one open.</p>
            <div className="cv-panel-sample">
              <SessionList
                sessions={SESSION_FIXTURES}
                selectedSessionId="s-1"
                now={FIXTURE_NOW}
                onSelectSession={noop}
                onTogglePin={noop}
                onRenameSession={noop}
                onArchiveSession={noop}
                onNewSession={noop}
              />
            </div>
          </div>
          <div className="cv-variant">
            <h3 className="cv-variant-title">Nothing pinned</h3>
            <p className="cv-state-note">The Pinned group is absent, not empty.</p>
            <div className="cv-panel-sample">
              <SessionList
                sessions={UNPINNED_SESSIONS}
                selectedSessionId="s-3"
                now={FIXTURE_NOW}
                onSelectSession={noop}
                onTogglePin={noop}
                onRenameSession={noop}
                onArchiveSession={noop}
                onNewSession={noop}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="design-section" aria-label="Stream states">
        <h2 className="design-section-title">Stream states</h2>
        <p className="design-section-lead">
          The stream is the conversation. The work between two messages folds into one row.
        </p>
        <div className="cv-states-grid">
          {STREAM_STATES.map((state) => (
            <div className="cv-state" key={state.title}>
              <h3 className="cv-variant-title">{state.title}</h3>
              <p className="cv-state-note">{state.note}</p>
              <TurnStream
                entries={state.entries}
                liveReply={LIVE_REPLY_FIXTURE}
                onViewTrace={noop}
                onRetry={noop}
                isActivityOpen={state.isActivityOpen}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="design-section" aria-label="Composer states">
        <h2 className="design-section-title">Composer states</h2>
        <p className="design-section-lead">
          One line that grows. The meter appears past half the window; a working turn turns Send
          into Stop and queues what you type.
        </p>
        <div className="cv-states-grid">
          <div className="cv-state">
            <h3 className="cv-variant-title">Quiet</h3>
            <p className="cv-state-note">Under half the window, nothing attached.</p>
            <Composer
              prompt=""
              onPromptChange={noop}
              isWorking={false}
              models={MODEL_FIXTURES}
              selectedModel={MODEL_FIXTURES[0]}
              onSelectModel={noop}
              meterPercent={30}
              attachments={[]}
              queuedPrompts={[]}
              onSubmitPrompt={noop}
              onStop={noop}
              onOpenContext={noop}
              onRemoveQueuedPrompt={noop}
              onAttach={noop}
            />
          </div>
          <div className="cv-state">
            <h3 className="cv-variant-title">Working</h3>
            <p className="cv-state-note">Stop in place of Send; the queue sits above the box.</p>
            <Composer
              prompt=""
              onPromptChange={noop}
              isWorking
              models={MODEL_FIXTURES}
              selectedModel={MODEL_FIXTURES[0]}
              onSelectModel={noop}
              meterPercent={60}
              attachments={CONTEXT_FIXTURE.attachments}
              queuedPrompts={QUEUED_PROMPT_FIXTURES}
              onSubmitPrompt={noop}
              onStop={noop}
              onOpenContext={noop}
              onRemoveQueuedPrompt={noop}
              onAttach={noop}
              onRemoveAttachment={noop}
            />
          </div>
        </div>
      </section>

      <section className="design-section" aria-label="Context panel">
        <h2 className="design-section-title">Context panel</h2>
        <p className="design-section-lead">
          The plan the model will see: one strip against the window, each layer with its tokens, and
          the compaction the meter also reaches.
        </p>
        <div className="cv-panel-sample">
          <ContextPanel
            context={CONTEXT_FIXTURE}
            isCollapsed={isContextCollapsed}
            onCollapsedChange={setIsContextCollapsed}
            onCompact={noop}
          />
        </div>
      </section>

      <section className="design-section" aria-label="Decisions">
        <h2 className="design-section-title">Decisions</h2>
        <ul className="design-decisions">
          <li>
            The chat UI owns its port: show capabilities a flow calls, and facts it records for
            flows to answer. It knows no other extension.
          </li>
          <li>
            A show capability feeds the open views over the view feed, never through the log
            (ADR-0017).
          </li>
          <li>A pin is a session fact, so it survives a restart and replays with the session.</li>
          <li>
            Attach draws only when a flow can answer it; the model picker draws when the provider
            lists models.
          </li>
        </ul>
      </section>
    </div>
  );
}
