import { useLayoutEffect, useRef, useState } from 'react';
import { buildTraceTree, Drawer, IconButton, TraceWaterfall } from '@anvil/ui';
import {
  ATTACHMENTS,
  CHAT_TRACE_FACTS,
  CONTEXT_PERCENT,
  PINNED_SESSION_IDS,
  SESSION_FIXTURES,
  STREAM_FIXTURES,
} from './chatFixtures';
import { Composer } from './Composer';
import { ContextPanel } from './ContextPanel';
import { SessionList } from './SessionList';
import { TurnStream } from './TurnStream';

const noop = (): void => {};

const CHAT_TRACE = buildTraceTree(CHAT_TRACE_FACTS);

function togglePin(pinnedSessionIds: ReadonlySet<string>, sessionId: string): Set<string> {
  const toggled = new Set(pinnedSessionIds);
  if (!toggled.delete(sessionId)) toggled.add(sessionId);
  return toggled;
}

/** The chat as built: the conversation fills the surface; sessions and the context plan
 * float over it, each drawn by the extension that owns it. */
export function ChatSurface() {
  const [selectedSessionId, setSelectedSessionId] = useState(SESSION_FIXTURES[0]?.id ?? '');
  const [pinnedSessionIds, setPinnedSessionIds] = useState<ReadonlySet<string>>(
    () => new Set(PINNED_SESSION_IDS),
  );
  const [isContextOpen, setIsContextOpen] = useState(true);
  const [isTraceOpen, setIsTraceOpen] = useState(false);
  const streamRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stream = streamRef.current;
    if (stream !== null) stream.scrollTop = stream.scrollHeight;
  }, []);
  return (
    <div className="cv-surface" data-context-open={isContextOpen ? 'true' : 'false'}>
      <div className="cv-stream" role="log" aria-label="Conversation" ref={streamRef}>
        <div className="cv-column">
          <TurnStream entries={STREAM_FIXTURES} onViewTrace={() => setIsTraceOpen(true)} />
        </div>
      </div>
      <div className="cv-dock">
        <div className="cv-column">
          <Composer
            isWorking
            meterPercent={CONTEXT_PERCENT}
            attachments={ATTACHMENTS}
            onOpenContext={() => setIsContextOpen(true)}
          />
        </div>
      </div>
      <SessionList
        sessions={SESSION_FIXTURES}
        selectedSessionId={selectedSessionId}
        pinnedSessionIds={pinnedSessionIds}
        onSelectSession={setSelectedSessionId}
        onTogglePin={(sessionId) => setPinnedSessionIds(togglePin(pinnedSessionIds, sessionId))}
      />
      {isContextOpen ? (
        <ContextPanel onClose={() => setIsContextOpen(false)} />
      ) : (
        <span className="cv-context-reopen">
          <IconButton
            icon="inspector"
            label="Open the context panel"
            onClick={() => setIsContextOpen(true)}
          />
        </span>
      )}
      <Drawer open={isTraceOpen} onClose={() => setIsTraceOpen(false)} title="Trace">
        <div className="cv-trace">
          <TraceWaterfall nodes={CHAT_TRACE} onSelect={noop} />
        </div>
      </Drawer>
    </div>
  );
}
