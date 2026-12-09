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
  onRenameSession,
  onArchiveSession,
  onNewSession,
}: {
  sessions: readonly ChatSession[];
  selectedSessionId: string | undefined;
  now: Date;
  onSelectSession: (sessionId: string) => void;
  onTogglePin: (session: ChatSession) => void;
  onRenameSession: (session: ChatSession, title: string) => void;
  onArchiveSession: (session: ChatSession) => void;
  onNewSession: () => void;
}) {
  const [search, setSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | undefined>(undefined);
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
              title={
                renamingId === session.id ? (
                  <RenameTitle
                    initialTitle={session.title}
                    onCommit={(title) => {
                      setRenamingId(undefined);
                      onRenameSession(session, title);
                    }}
                    onCancel={() => setRenamingId(undefined)}
                  />
                ) : (
                  session.title
                )
              }
              trailing={
                session.status === 'idle' ? undefined : <SessionGlyph status={session.status} />
              }
              isSelected={session.id === selectedSessionId}
              isEmphasised={session.isUnread}
              // A row under edit is a div, not a button: the rename input lives inside it.
              onSelect={renamingId === session.id ? undefined : () => onSelectSession(session.id)}
              actions={
                <>
                  <IconButton
                    icon="pin"
                    label={session.isPinned ? `Unpin ${session.title}` : `Pin ${session.title}`}
                    pressed={session.isPinned}
                    onClick={() => onTogglePin(session)}
                  />
                  <IconButton
                    icon="pencil"
                    label={`Rename ${session.title}`}
                    onClick={() => setRenamingId(session.id)}
                  />
                  <IconButton
                    icon="archive"
                    label={`Archive ${session.title}`}
                    onClick={() => onArchiveSession(session)}
                  />
                </>
              }
            />
          ))}
        </ListGroup>
      ))}
    </FloatingPanel>
  );
}

function RenameTitle({
  initialTitle,
  onCommit,
  onCancel,
}: {
  initialTitle: string;
  onCommit: (title: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialTitle);
  const commit = (): void => {
    const title = value.trim();
    if (title === '' || title === initialTitle) onCancel();
    else onCommit(title);
  };
  return (
    <input
      className="anvil-input"
      aria-label="New title"
      value={value}
      // biome-ignore lint/a11y/noAutofocus: the pencil click asks to edit the title; focus follows the click
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
        if (event.key === 'Escape') onCancel();
      }}
    />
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
