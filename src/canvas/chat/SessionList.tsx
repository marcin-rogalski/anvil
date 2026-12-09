import { Icon, IconButton, Input } from '@anvil/ui';
import type { SessionFixture } from './chatFixtures';

const noop = (): void => {};

const DAYS = ['Today', 'Yesterday', 'Earlier'] as const;

function groupSessions(
  sessions: readonly SessionFixture[],
  pinnedSessionIds: ReadonlySet<string>,
): { readonly label: string; readonly sessions: readonly SessionFixture[] }[] {
  const pinned = sessions.filter((session) => pinnedSessionIds.has(session.id));
  const unpinned = sessions.filter((session) => !pinnedSessionIds.has(session.id));
  return [
    { label: 'Pinned', sessions: pinned },
    ...DAYS.map((day) => ({
      label: day,
      sessions: unpinned.filter((session) => session.day === day),
    })),
  ].filter((group) => group.sessions.length > 0);
}

/** The sidebar slot: pinned sessions first, then every other one under its day. */
export function SessionList({
  sessions,
  selectedSessionId,
  pinnedSessionIds,
  onSelectSession,
  onTogglePin,
}: {
  sessions: readonly SessionFixture[];
  selectedSessionId: string;
  pinnedSessionIds: ReadonlySet<string>;
  onSelectSession: (sessionId: string) => void;
  onTogglePin: (sessionId: string) => void;
}) {
  return (
    <aside className="cv-sessions" aria-label="Sessions">
      <div className="cv-panel-head">
        <h3 className="cv-panel-label">Sessions</h3>
        <IconButton icon="plus" label="New session" onClick={noop} />
      </div>
      <Input ariaLabel="Search sessions" placeholder="Search" value="" onChange={noop} />
      <div className="cv-session-groups">
        {groupSessions(sessions, pinnedSessionIds).map((group) => (
          <section className="cv-session-group" key={group.label} aria-label={group.label}>
            <h4 className="cv-session-day">{group.label}</h4>
            <ul className="cv-session-list">
              {group.sessions.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  isSelected={session.id === selectedSessionId}
                  isPinned={pinnedSessionIds.has(session.id)}
                  onSelect={() => onSelectSession(session.id)}
                  onTogglePin={() => onTogglePin(session.id)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}

function SessionRow({
  session,
  isSelected,
  isPinned,
  onSelect,
  onTogglePin,
}: {
  session: SessionFixture;
  isSelected: boolean;
  isPinned: boolean;
  onSelect: () => void;
  onTogglePin: () => void;
}) {
  return (
    <li
      className="cv-session-row"
      aria-current={isSelected ? 'true' : undefined}
      data-unread={session.isUnread ? 'true' : undefined}
    >
      <button type="button" className="cv-session" onClick={onSelect}>
        <span className="cv-session-title">{session.title}</span>
        {session.status === 'working' ? (
          <span className="cv-session-glyph" role="img" aria-label="Working">
            <Icon name="pulse" size={12} />
          </span>
        ) : null}
        {session.status === 'needs-input' ? (
          <span
            className="cv-session-glyph"
            data-tone="attention"
            role="img"
            aria-label="Needs input"
          >
            <Icon name="alert" size={12} />
          </span>
        ) : null}
      </button>
      <button
        type="button"
        className="cv-pin"
        aria-label={isPinned ? `Unpin ${session.title}` : `Pin ${session.title}`}
        aria-pressed={isPinned}
        onClick={onTogglePin}
      >
        <Icon name="pin" size={12} />
      </button>
    </li>
  );
}
