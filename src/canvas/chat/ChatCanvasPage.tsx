import './chat.css';
import { ATTACHMENTS, PINNED_SESSION_IDS, SESSION_FIXTURES, STREAM_FIXTURES } from './chatFixtures';
import type { StreamEntry } from './chatFixtures';
import { ChatSurface } from './ChatSurface';
import { Composer } from './Composer';
import { ContextPanel } from './ContextPanel';
import { SessionList } from './SessionList';
import { TurnStream } from './TurnStream';

const noop = (): void => {};

function entriesById(...ids: readonly string[]): StreamEntry[] {
  return STREAM_FIXTURES.filter((entry) => ids.includes(entry.id));
}

const STREAM_STATES: readonly {
  title: string;
  note: string;
  entries: readonly StreamEntry[];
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

/** The chat's page on the design canvas: the surface, then each part on its own. */
export function ChatCanvasPage() {
  return (
    <div className="design-page">
      <section className="design-section" aria-label="Chat surface">
        <h2 className="design-section-title">Chat surface</h2>
        <p className="design-section-lead">
          The conversation is the surface. Sessions float on the left, the context plan on the
          right, the prompt docks at the bottom.
        </p>
        <ChatSurface />
      </section>

      <section className="design-section" aria-label="Session list">
        <h2 className="design-section-title">Session list</h2>
        <p className="design-section-lead">
          Quiet rows: the title only, an accent bar on the open session, a glyph at the far edge for
          one working or one waiting on you, a heavier title for a reply you have not read. Pinned
          sessions come first, then the rest under their day. The pin shows on hover.
        </p>
        <div className="cv-variants">
          <div className="cv-variant">
            <h3 className="cv-variant-title">As drawn</h3>
            <p className="cv-state-note">One pinned session; the working one open.</p>
            <SessionList
              sessions={SESSION_FIXTURES}
              selectedSessionId="s-1"
              pinnedSessionIds={new Set(PINNED_SESSION_IDS)}
              onSelectSession={noop}
              onTogglePin={noop}
            />
          </div>
          <div className="cv-variant">
            <h3 className="cv-variant-title">Nothing pinned</h3>
            <p className="cv-state-note">The Pinned group is absent, not empty.</p>
            <SessionList
              sessions={SESSION_FIXTURES}
              selectedSessionId="s-3"
              pinnedSessionIds={new Set()}
              onSelectSession={noop}
              onTogglePin={noop}
            />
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
                onViewTrace={noop}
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
            <Composer isWorking={false} meterPercent={30} attachments={[]} onOpenContext={noop} />
          </div>
          <div className="cv-state">
            <h3 className="cv-variant-title">Working</h3>
            <p className="cv-state-note">Stop in place of Send; the queue sits above the box.</p>
            <Composer isWorking meterPercent={60} attachments={ATTACHMENTS} onOpenContext={noop} />
          </div>
        </div>
      </section>

      <section className="design-section" aria-label="Context panel">
        <h2 className="design-section-title">Context panel</h2>
        <p className="design-section-lead">
          The plan the model will see: one strip against the window, each layer with its tokens, and
          the compaction the meter also reaches.
        </p>
        <div className="cv-context-sample">
          <ContextPanel onClose={noop} />
        </div>
      </section>

      <section className="design-section" aria-label="Open decisions">
        <h2 className="design-section-title">Open decisions</h2>
        <ul className="design-decisions">
          <li>
            Where a pin lives: recommended, a fact the `sessions` extension writes, like a rename,
            so a pin survives a restart and replays with the session.
          </li>
          <li>
            How one surface shows views from three extensions: recommended, slots — `chat` declares
            them, `sessions` and `context` fill them. An ADR first.
          </li>
          <li>
            Where the turn runs: recommended, a flow document with no tool use in this epic; an
            agent that calls capabilities as tools waits for its own ADR.
          </li>
          <li>Where sessions live: recommended, facts in the log; fork and resume replay them.</li>
        </ul>
      </section>
    </div>
  );
}
