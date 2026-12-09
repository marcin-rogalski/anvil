import { useState } from 'react';
import { FloatingPanel, Icon, IconButton, Input, ListGroup, ListItem } from '@anvil/ui';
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
    <FloatingPanel
      side="start"
      label="Sessions"
      title="Sessions"
      actions={<IconButton icon="plus" label="New session" onClick={onNewSession} />}
    >
      <div className="cv-session-search">
        <Input
          ariaLabel="Search sessions"
          placeholder="Search"
          value={search}
          onChange={setSearch}
        />
      </div>
      {groups.length === 0 ? (
        <p className="cv-session-empty">
          {sessions.length === 0 ? 'No sessions yet' : 'No session matches'}
        </p>
      ) : null}
      {groups.map((group) => (
        <ListGroup key={group.label} label={group.label}>
          {group.sessions.map((session) => (
            <ListItem
              key={session.id}
              title={session.title}
              trailing={
                session.status === 'idle' ? undefined : <SessionGlyph status={session.status} />
              }
              isSelected={session.id === selectedSessionId}
              isEmphasised={session.isUnread}
              onSelect={() => onSelectSession(session.id)}
              actions={
                <IconButton
                  icon="pin"
                  label={session.isPinned ? `Unpin ${session.title}` : `Pin ${session.title}`}
                  pressed={session.isPinned}
                  onClick={() => onTogglePin(session)}
                />
              }
            />
          ))}
        </ListGroup>
      ))}
    </FloatingPanel>
  );
}

function SessionGlyph({ status }: { status: 'working' | 'needsInput' }) {
  return status === 'working' ? (
    <span className="cv-session-glyph" role="img" aria-label="Working">
      <Icon name="pulse" size={12} />
    </span>
  ) : (
    <span className="cv-session-glyph" data-tone="attention" role="img" aria-label="Needs input">
      <Icon name="alert" size={12} />
    </span>
  );
}
