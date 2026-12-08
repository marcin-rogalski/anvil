import './chat.css';
import { ChatSurface } from './ChatSurface';
import { Composer } from './Composer';
import { ContextPanel } from './ContextPanel';
import { TURN_FIXTURES } from './chatFixtures';
import type { TurnFixture } from './chatFixtures';
import { TurnStream } from './TurnStream';

const noop = (): void => {};

function turnsOfKind(kind: TurnFixture['kind']): TurnFixture[] {
  return TURN_FIXTURES.filter((turn) => turn.kind === kind);
}

const TURN_STATES: readonly { title: string; note: string; turns: readonly TurnFixture[] }[] = [
  {
    title: 'Thinking',
    note: 'One folded row; the summary opens on click.',
    turns: turnsOfKind('thinking'),
  },
  {
    title: 'A capability call',
    note: 'The id and its cost stay visible; the detail opens.',
    turns: turnsOfKind('call'),
  },
  {
    title: 'A reply',
    note: 'A finished reply links to its trace in the waterfall.',
    turns: turnsOfKind('reply').filter((turn) => turn.kind === 'reply' && !turn.isStreaming),
  },
  {
    title: 'Context compacted',
    note: 'An entry in the stream; it opens to the summary.',
    turns: turnsOfKind('compacted'),
  },
  {
    title: 'A reply streaming',
    note: 'The cursor marks the live tail; no trace link yet.',
    turns: turnsOfKind('reply').filter(
      (turn) => turn.kind === 'reply' && turn.isStreaming === true,
    ),
  },
  {
    title: 'Stopped',
    note: 'The partial text stays; the turn is over.',
    turns: turnsOfKind('stopped'),
  },
  {
    title: 'Failed',
    note: 'The reason the turn ended, beside the partial text.',
    turns: turnsOfKind('failed'),
  },
];

/** The chat's page on the design canvas: the surface, then each part on its own. */
export function ChatCanvasPage() {
  return (
    <div className="design-page">
      <section className="design-section" aria-label="Chat surface">
        <h2 className="design-section-title">Chat surface</h2>
        <p className="design-section-lead">
          Sessions in the sidebar slot, the stream and the composer in the content, the context plan
          in the panel slot. Each part is drawn by the extension that owns it.
        </p>
        <div className="design-panel">
          <ChatSurface />
        </div>
      </section>

      <section className="design-section" aria-label="Turn states">
        <h2 className="design-section-title">Turn states</h2>
        <p className="design-section-lead">Every row the stream can hold, on its own.</p>
        <div className="cv-states-grid">
          {TURN_STATES.map((state) => (
            <div className="design-panel" key={state.title}>
              <h3 className="design-section-title">{state.title}</h3>
              <p className="cv-state-note">{state.note}</p>
              <TurnStream turns={state.turns} onViewTrace={noop} />
            </div>
          ))}
        </div>
      </section>

      <section className="design-section" aria-label="Composer states">
        <h2 className="design-section-title">Composer states</h2>
        <p className="design-section-lead">
          The meter stays quiet below half the window; a working turn shows Stop and the queue.
        </p>
        <div className="cv-states-grid">
          <div className="design-panel">
            <h3 className="design-section-title">Quiet</h3>
            <p className="cv-state-note">Under half the window: no meter, no Stop.</p>
            <Composer isWorking={false} meterPercent={30} onOpenContext={noop} />
          </div>
          <div className="design-panel">
            <h3 className="design-section-title">Working</h3>
            <p className="cv-state-note">Stop beside Send; queued prompts stay editable.</p>
            <Composer isWorking meterPercent={60} onOpenContext={noop} />
          </div>
        </div>
      </section>

      <section className="design-section" aria-label="Context panel">
        <h2 className="design-section-title">Context panel</h2>
        <p className="design-section-lead">
          The plan the model will see: each layer with its tokens, the total against the window, and
          the compaction the meter's click and the panel's button both reach.
        </p>
        <div className="design-panel">
          <ContextPanel onClose={noop} />
        </div>
      </section>

      <section className="design-section" aria-label="Open decisions">
        <h2 className="design-section-title">Open decisions</h2>
        <ul className="design-decisions">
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
