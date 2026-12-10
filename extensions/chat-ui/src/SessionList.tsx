import { useEffect, useState } from 'react';
import { FloatingPanel, Icon, IconButton, Input, ListGroup, ListItem } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { ChatSession, SessionSearchResult } from './ChatUiPort';
import { sessionSearchResultSchema } from './ChatUiPort';
import { calculateSessionGroups } from './sessionGroups';

const SEARCH_DEBOUNCE_MS = 200;

/** The floating session list: pinned first, then every other session under its day.
 * A non-empty search replaces the groups with the log's ranked search results. */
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
  const [results, setResults] = useState<readonly SessionSearchResult[]>([]);
  const needle = search.trim();

  useEffect(() => {
    if (needle === '') {
      setResults([]);
      return;
    }
    // A slow answer to an old query must not overwrite a newer one.
    let stale = false;
    const timer = setTimeout(() => {
      void getIpcClient()
        .invoke('capabilities.invoke', {
          capabilityId: 'sessions.search',
          input: { query: needle },
        })
        .then((response) => {
          if (stale) return;
          const output = response.status === 'invoked' ? response.output : undefined;
          const parsed = sessionSearchResultSchema
            .array()
            .safeParse((output as { results?: unknown } | undefined)?.results);
          setResults(parsed.success ? parsed.data : []);
        })
        .catch(() => {
          if (!stale) setResults([]);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [needle]);

  const groups = calculateSessionGroups(sessions, now);
  const row = (session: ChatSession, snippet?: string) => (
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
          <>
            {session.title}
            {snippet === undefined ? null : (
              // The log's snippet marks the matched words; the row shows them as text.
              <span className="cv-session-snippet">{snippet.replace(/<\/?mark>/g, '')}</span>
            )}
          </>
        )
      }
      trailing={session.status === 'idle' ? undefined : <SessionGlyph status={session.status} />}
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
  );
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
      {needle === '' ? (
        <>
          {groups.length === 0 ? <p className="cv-session-empty">No sessions yet</p> : null}
          {groups.map((group) => (
            <ListGroup key={group.label} label={group.label}>
              {group.sessions.map((session) => row(session))}
            </ListGroup>
          ))}
        </>
      ) : (
        <>
          {results.length === 0 ? <p className="cv-session-empty">No session matches</p> : null}
          <ListGroup label="Matches">
            {results.map((result) => row(result, result.snippet))}
          </ListGroup>
        </>
      )}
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
