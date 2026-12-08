import { Button, IconButton, Input } from '@anvil/ui';
import type { SessionFixture } from './chatFixtures';

const noop = (): void => {};

/** The sidebar slot: every conversation, its status, and the actions a row takes on hover. */
export function SessionList({
  sessions,
  selectedSessionId,
  onSelectSession,
}: {
  sessions: readonly SessionFixture[];
  selectedSessionId: string;
  onSelectSession: (sessionId: string) => void;
}) {
  return (
    <aside className="cv-sessions" aria-label="Sessions">
      <div className="cv-sessions-head">
        <Button variant="primary" size="sm" onClick={noop}>
          New session
        </Button>
        <Input ariaLabel="Search sessions" placeholder="Search" value="" onChange={noop} />
      </div>
      <ul className="cv-session-list">
        {sessions.map((session) => (
          <li key={session.id} className="cv-session-row">
            <button
              type="button"
              className={session.id === selectedSessionId ? 'cv-session is-selected' : 'cv-session'}
              aria-current={session.id === selectedSessionId ? 'true' : undefined}
              onClick={() => onSelectSession(session.id)}
            >
              <span className="cv-dot" data-status={session.status} aria-hidden="true" />
              <span className="cv-session-title">{session.title}</span>
              {session.isUnread ? (
                <span className="cv-unread" role="img" aria-label="Unread" />
              ) : null}
              <span className="cv-session-time">{session.updated}</span>
            </button>
            <span className="cv-session-actions">
              <IconButton icon="pencil" label={`Rename ${session.title}`} onClick={noop} />
              <IconButton icon="close" label={`Archive ${session.title}`} onClick={noop} />
            </span>
          </li>
        ))}
      </ul>
      <p className="cv-legend">
        <span className="cv-dot" data-status="working" aria-hidden="true" /> working
        <span className="cv-dot" data-status="needs-input" aria-hidden="true" /> needs input
        <span className="cv-dot" data-status="completed" aria-hidden="true" /> finished
      </p>
    </aside>
  );
}
