import { useLayoutEffect, useRef, useState } from 'react';
import { IconButton } from '@anvil/ui';
import type { ChatSession, ShowContextInput, ShowConversationInput } from './ChatUiPort';
import { Composer } from './Composer';
import { ContextPanel, calculateContextPercent } from './ContextPanel';
import { SessionList } from './SessionList';
import { TurnStream } from './TurnStream';
import type { LiveReply } from './TurnStream';

/** Everything the surface can ask of whoever draws it. */
export interface ChatSurfaceActions {
  readonly onSelectSession: (sessionId: string) => void;
  readonly onTogglePin: (session: ChatSession) => void;
  readonly onNewSession: () => void;
  readonly onSubmitPrompt: (text: string) => void;
  readonly onStop: () => void;
  readonly onRetry: (exchangeId: string) => void;
  readonly onCompact: () => void;
  readonly onRemoveQueuedPrompt: (queuedPromptId: string) => void;
  readonly onViewTrace: (traceId: string) => void;
  readonly onAttach?: (() => void) | undefined;
  readonly onRemoveAttachment?:
    | ((attachment: ShowContextInput['attachments'][number]) => void)
    | undefined;
}

/** The chat: the conversation fills the surface; sessions and the context plan float over it. */
export function ChatSurface({
  sessions,
  selectedSessionId,
  conversation,
  liveReply,
  context,
  now,
  actions,
}: {
  sessions: readonly ChatSession[];
  selectedSessionId: string | undefined;
  conversation: ShowConversationInput | undefined;
  liveReply: LiveReply | undefined;
  context: ShowContextInput | undefined;
  now: Date;
  actions: ChatSurfaceActions;
}) {
  const [isContextOpen, setIsContextOpen] = useState(true);
  const streamRef = useRef<HTMLDivElement>(null);
  const entries = conversation?.entries ?? [];
  const lastEntry = entries.at(-1);
  const isWorking = lastEntry?.kind === 'exchange' && lastEntry.reply === undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: new entries and streamed text grow the log, and each growth scrolls it to the tail
  useLayoutEffect(() => {
    const stream = streamRef.current;
    if (stream !== null) stream.scrollTop = stream.scrollHeight;
  }, [entries.length, liveReply?.text]);
  return (
    <div className="cv-surface" data-context-open={isContextOpen ? 'true' : 'false'}>
      <div className="cv-stream" role="log" aria-label="Conversation" ref={streamRef}>
        <div className="cv-column">
          {entries.length === 0 ? (
            <p className="cv-stream-empty">
              {selectedSessionId === undefined ? 'Ask anything to start a session' : 'Loading…'}
            </p>
          ) : (
            <TurnStream
              entries={entries}
              liveReply={liveReply}
              onViewTrace={actions.onViewTrace}
              onRetry={actions.onRetry}
            />
          )}
        </div>
      </div>
      <div className="cv-dock">
        <div className="cv-column">
          <Composer
            isWorking={isWorking}
            modelLabel={context?.model}
            meterPercent={context === undefined ? undefined : calculateContextPercent(context)}
            attachments={context?.attachments ?? []}
            queuedPrompts={conversation?.queuedPrompts ?? []}
            onSubmitPrompt={actions.onSubmitPrompt}
            onStop={actions.onStop}
            onOpenContext={() => setIsContextOpen(true)}
            onRemoveQueuedPrompt={actions.onRemoveQueuedPrompt}
            onAttach={actions.onAttach}
            onRemoveAttachment={actions.onRemoveAttachment}
          />
        </div>
      </div>
      <SessionList
        sessions={sessions}
        selectedSessionId={selectedSessionId}
        now={now}
        onSelectSession={actions.onSelectSession}
        onTogglePin={actions.onTogglePin}
        onNewSession={actions.onNewSession}
      />
      {isContextOpen ? (
        <ContextPanel
          context={context}
          onClose={() => setIsContextOpen(false)}
          onCompact={actions.onCompact}
        />
      ) : (
        <span className="cv-context-reopen">
          <IconButton
            icon="inspector"
            label="Open the context panel"
            onClick={() => setIsContextOpen(true)}
          />
        </span>
      )}
    </div>
  );
}
