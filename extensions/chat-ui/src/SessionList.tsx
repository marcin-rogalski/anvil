import { useState } from 'react';
import { Icon, IconButton, Input } from '@anvil/ui';
import type { ChatSession } from './ChatUiPort';
import { calculateSessionGroups } from './sessionGroups';

/** The floating session list: pinned first, then every other session under its day. */
export function SessionList({
  sessions,
  selectedSessionId,
  now,
  onSelectSession,
  onTogglePin,
  onNewSession,
}: {
  sessions: readonly ChatSession[];
  selectedSessionId: string | undefined;
  now: Date;
  onSelectSession: (sessionId: string) => void;
  onTogglePin: (session: ChatSession) => void;
  onNewSession: () => void;
}) {
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const matching =
    needle === ''
      ? sessions
      : sessions.filter((session) => session.title.toLowerCase().includes(needle));
  const groups = calculateSessionGroups(matching, now);
  return (
    <aside className="cv-sessions" aria-label="Sessions">
      <div className="cv-panel-head">
        <h3 className="cv-panel-label">Sessions</h3>
        <IconButton icon="plus" label="New session" onClick={onNewSession} />
      </div>
      <Input ariaLabel="Search sessions" placeholder="Search" value={search} onChange={setSearch} />
      <div className="cv-session-groups">
        {groups.length === 0 ? (
          <p className="cv-session-empty">
            {sessions.length === 0 ? 'No sessions yet' : 'No session matches'}
          </p>
        ) : null}
        {groups.map((group) => (
          <section className="cv-session-group" key={group.label} aria-label={group.label}>
            <h4 className="cv-session-day">{group.label}</h4>
            <ul className="cv-session-list">
              {group.sessions.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  isSelected={session.id === selectedSessionId}
                  onSelect={() => onSelectSession(session.id)}
                  onTogglePin={() => onTogglePin(session)}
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
  onSelect,
  onTogglePin,
}: {
  session: ChatSession;
  isSelected: boolean;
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
        {session.status === 'needsInput' ? (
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
        aria-label={session.isPinned ? `Unpin ${session.title}` : `Pin ${session.title}`}
        aria-pressed={session.isPinned}
        onClick={onTogglePin}
      >
        <Icon name="pin" size={12} />
      </button>
    </li>
  );
}
