import { useState } from 'react';
import { buildTraceTree, Drawer, TraceWaterfall } from '@anvil/ui';
import { CHAT_TRACE_FACTS, CONTEXT_PERCENT, SESSION_FIXTURES, TURN_FIXTURES } from './chatFixtures';
import { Composer } from './Composer';
import { ContextPanel } from './ContextPanel';
import { SessionList } from './SessionList';
import { TurnStream } from './TurnStream';

const noop = (): void => {};

const CHAT_TRACE = buildTraceTree(CHAT_TRACE_FACTS);

/** The chat surface as built: sessions in the sidebar slot, stream and composer in the
 * content, the context plan in the panel slot — each part drawn by its own extension. */
export function ChatSurface() {
  const [selectedSessionId, setSelectedSessionId] = useState(SESSION_FIXTURES[0]?.id ?? '');
  const [isContextOpen, setIsContextOpen] = useState(true);
  const [isTraceOpen, setIsTraceOpen] = useState(false);
  return (
    <div className="cv-surface">
      <SessionList
        sessions={SESSION_FIXTURES}
        selectedSessionId={selectedSessionId}
        onSelectSession={setSelectedSessionId}
      />
      <div className="cv-main">
        <div className="cv-stream" role="log" aria-label="Conversation">
          <TurnStream turns={TURN_FIXTURES} onViewTrace={() => setIsTraceOpen(true)} />
        </div>
        <Composer
          isWorking
          meterPercent={CONTEXT_PERCENT}
          onOpenContext={() => setIsContextOpen(true)}
        />
      </div>
      {isContextOpen ? <ContextPanel onClose={() => setIsContextOpen(false)} /> : null}
      <Drawer open={isTraceOpen} onClose={() => setIsTraceOpen(false)} title="Trace">
        <div className="cv-trace">
          <TraceWaterfall nodes={CHAT_TRACE} onSelect={noop} />
        </div>
      </Drawer>
    </div>
  );
}
