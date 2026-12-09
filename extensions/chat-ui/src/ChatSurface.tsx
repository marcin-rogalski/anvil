import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CanvasSurface, ScrollArea } from '@anvil/ui';
import type { ChatModel, ChatSession, ShowContextInput, ShowConversationInput } from './ChatUiPort';
import { Composer } from './Composer';
import { ContextPanel, calculateContextPercent } from './ContextPanel';
import { SessionList } from './SessionList';
import { TurnStream } from './TurnStream';
import type { LiveReply } from './TurnStream';

/** Everything the surface can ask of whoever draws it. */
export interface ChatSurfaceActions {
  readonly onSelectSession: (sessionId: string) => void;
  readonly onTogglePin: (session: ChatSession) => void;
  readonly onRenameSession: (session: ChatSession, title: string) => void;
  readonly onArchiveSession: (session: ChatSession) => void;
  readonly onNewSession: () => void;
  readonly onSubmitPrompt: (text: string) => void;
  readonly onStop: () => void;
  readonly onRetry: (exchangeId: string) => void;
  readonly onCompact: () => void;
  readonly onRemoveQueuedPrompt: (queuedPromptId: string) => void;
  readonly onViewTrace: (traceId: string) => void;
  readonly onPromptChange: (text: string) => void;
  readonly onSelectModel: (model: ChatModel) => void;
  readonly onAttach?: (() => void) | undefined;
  readonly onRemoveAttachment?:
    | ((attachment: ShowContextInput['attachments'][number]) => void)
    | undefined;
}

/** The chat: the conversation fills the surface; sessions and the context plan float over it. */
export function ChatSurface({
  sessions,
  selectedSessionId,
  draft,
  conversation,
  liveReply,
  context,
  models,
  selectedModel,
  now,
  actions,
  children,
}: {
  sessions: readonly ChatSession[];
  selectedSessionId: string | undefined;
  draft: string;
  conversation: ShowConversationInput | undefined;
  liveReply: LiveReply | undefined;
  context: ShowContextInput | undefined;
  models: readonly ChatModel[];
  selectedModel: ChatModel | undefined;
  now: Date;
  actions: ChatSurfaceActions;
  /** What floats over the conversation, as the CSS rule for the surface's drawer expects. */
  children?: ReactNode;
}) {
  const [isContextCollapsed, setIsContextCollapsed] = useState(false);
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
    <CanvasSurface className="cv-surface">
      <ScrollArea className="cv-stream" logLabel="Conversation" ref={streamRef}>
        <div className="cv-column">
          {entries.length === 0 ? null : (
            <TurnStream
              entries={entries}
              liveReply={liveReply}
              onViewTrace={actions.onViewTrace}
              onRetry={actions.onRetry}
            />
          )}
        </div>
      </ScrollArea>
      {entries.length === 0 ? (
        <p className="cv-stream-empty">
          {selectedSessionId === undefined ? 'Ask anything to start a session' : 'Loading…'}
        </p>
      ) : null}
      <div className="cv-dock">
        <div className="cv-column">
          <Composer
            prompt={draft}
            onPromptChange={actions.onPromptChange}
            isWorking={isWorking}
            models={models}
            selectedModel={selectedModel}
            onSelectModel={actions.onSelectModel}
            meterPercent={context === undefined ? undefined : calculateContextPercent(context)}
            attachments={context?.attachments ?? []}
            queuedPrompts={conversation?.queuedPrompts ?? []}
            onSubmitPrompt={actions.onSubmitPrompt}
            onStop={actions.onStop}
            onOpenContext={() => setIsContextCollapsed(false)}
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
        onRenameSession={actions.onRenameSession}
        onArchiveSession={actions.onArchiveSession}
        onNewSession={actions.onNewSession}
      />
      <ContextPanel
        context={context}
        isCollapsed={isContextCollapsed}
        onCollapsedChange={setIsContextCollapsed}
        onCompact={actions.onCompact}
      />
      {children}
    </CanvasSurface>
  );
}
