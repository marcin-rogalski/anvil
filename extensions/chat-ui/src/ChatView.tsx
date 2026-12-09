import './chat.css';
import { useEffect, useState } from 'react';
import { getIpcClient } from '@anvil/sdk';
import { useFacts, useViewFeed } from '@anvil/sdk/react';
import { ChatSurface } from './ChatSurface';
import type { ChatSurfaceActions } from './ChatSurface';
import {
  CHAT_UI_EXTENSION_ID,
  CHAT_UI_FEEDS,
  showContextInputSchema,
  showConversationInputSchema,
  showModelsInputSchema,
  showReplyInputSchema,
  showSessionsInputSchema,
} from './ChatUiPort';
import type { ChatModel, ChatUiFactPayloads } from './ChatUiPort';
import { TraceDrawer } from './TraceDrawer';
import { useStreamText } from './useStreamText';

type Selection =
  | { readonly kind: 'followFeed' }
  | { readonly kind: 'newSession' }
  | { readonly kind: 'session'; readonly sessionId: string };

function recordChatUiFact<T extends keyof ChatUiFactPayloads>(
  type: T,
  payload: ChatUiFactPayloads[T],
): void {
  void getIpcClient().invoke('facts.record', { type, payload, traceId: crypto.randomUUID() });
}

/** The chat as the shell shows it: drawn from what flows feed it, reporting what the person does. */
export function ChatView() {
  const sessions = useViewFeed(
    CHAT_UI_EXTENSION_ID,
    CHAT_UI_FEEDS['chat-ui.showSessions'].key,
    showSessionsInputSchema,
  );
  const conversation = useViewFeed(
    CHAT_UI_EXTENSION_ID,
    CHAT_UI_FEEDS['chat-ui.showConversation'].key,
    showConversationInputSchema,
  );
  const reply = useViewFeed(
    CHAT_UI_EXTENSION_ID,
    CHAT_UI_FEEDS['chat-ui.showReply'].key,
    showReplyInputSchema,
  );
  const context = useViewFeed(
    CHAT_UI_EXTENSION_ID,
    CHAT_UI_FEEDS['chat-ui.showContext'].key,
    showContextInputSchema,
  );
  const models = useViewFeed(
    CHAT_UI_EXTENSION_ID,
    CHAT_UI_FEEDS['chat-ui.showModels'].key,
    showModelsInputSchema,
  );
  const [selection, setSelection] = useState<Selection>({ kind: 'followFeed' });
  // One draft per session, kept while the person switches between them.
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [openTraceId, setOpenTraceId] = useState<string | undefined>(undefined);
  // The pick of a session that does not exist yet; an open session's pick travels as a fact.
  const [pendingModel, setPendingModel] = useState<ChatModel | undefined>(undefined);

  useEffect(() => {
    recordChatUiFact('chat-ui.opened', {});
  }, []);

  const selectedSessionId =
    selection.kind === 'session'
      ? selection.sessionId
      : selection.kind === 'followFeed'
        ? conversation?.sessionId
        : undefined;
  const shownConversation =
    conversation?.sessionId === selectedSessionId ? conversation : undefined;
  const shownReply =
    reply !== undefined && reply.sessionId === selectedSessionId ? reply : undefined;
  const liveText = useStreamText(shownReply?.streamId);
  const liveThinking = useStreamText(shownReply?.thinkingStreamId);
  const recordForSession = <T extends keyof ChatUiFactPayloads>(
    type: T,
    payloadFor: (sessionId: string) => ChatUiFactPayloads[T],
  ): void => {
    if (selectedSessionId !== undefined) recordChatUiFact(type, payloadFor(selectedSessionId));
  };

  const listedModels = models?.models ?? [];
  // The context of the session on screen: another session's plan must not decide the pick.
  const contextForSession = context?.sessionId === selectedSessionId ? context : undefined;
  // What the next turn runs on: the person's pick, else the session's model when the server
  // lists it, else the first model the server lists.
  const selectedModel =
    pendingModel ??
    (contextForSession === undefined
      ? undefined
      : listedModels.find((entry) => entry.model === contextForSession.model)) ??
    listedModels[0];

  const draftKey = selectedSessionId ?? 'new';
  const actions: ChatSurfaceActions = {
    onSelectSession: (sessionId) => {
      setSelection({ kind: 'session', sessionId });
      setPendingModel(undefined);
      recordChatUiFact('chat-ui.sessionSelected', { sessionId });
    },
    onTogglePin: (session) =>
      recordChatUiFact('chat-ui.pinToggled', {
        sessionId: session.id,
        isPinned: !session.isPinned,
      }),
    onRenameSession: (session, title) =>
      recordChatUiFact('chat-ui.renameRequested', { sessionId: session.id, title }),
    onArchiveSession: (session) => {
      recordChatUiFact('chat-ui.archiveRequested', { sessionId: session.id });
      // An archived session has no row left to show its conversation under.
      if (selectedSessionId === session.id) setSelection({ kind: 'newSession' });
    },
    onNewSession: () => {
      setSelection({ kind: 'newSession' });
      setPendingModel(undefined);
    },
    onSelectModel: (model) => {
      setPendingModel(model);
      if (selectedSessionId !== undefined) {
        recordChatUiFact('chat-ui.modelSelected', {
          sessionId: selectedSessionId,
          model: model.model,
          contextTokens: model.contextTokens,
        });
      }
    },
    onSubmitPrompt: (text) => {
      const model =
        selectedModel === undefined
          ? {}
          : { model: selectedModel.model, contextTokens: selectedModel.contextTokens };
      if (selectedSessionId === undefined) {
        setSelection({ kind: 'followFeed' });
        recordChatUiFact('chat-ui.promptSubmitted', { text, ...model });
        return;
      }
      const lastEntry = shownConversation?.entries.at(-1);
      const isWorking = lastEntry?.kind === 'exchange' && lastEntry.reply === undefined;
      if (isWorking) {
        recordChatUiFact('chat-ui.promptQueued', {
          sessionId: selectedSessionId,
          text,
          ...model,
        });
        return;
      }
      recordChatUiFact('chat-ui.promptSubmitted', {
        sessionId: selectedSessionId,
        text,
        ...model,
      });
    },
    onStop: () => {
      const workingEntry = shownConversation?.entries.at(-1);
      // The reply feed still names the last turn until the new one's stream opens.
      if (
        selectedSessionId === undefined ||
        shownReply === undefined ||
        workingEntry?.id !== shownReply.exchangeId
      )
        return;
      recordChatUiFact('chat-ui.stopRequested', {
        sessionId: selectedSessionId,
        exchangeId: shownReply.exchangeId,
        streamId: shownReply.streamId,
      });
    },
    onRetry: (exchangeId) =>
      recordForSession('chat-ui.retryRequested', (sessionId) => ({ sessionId, exchangeId })),
    onCompact: () => recordForSession('chat-ui.compactRequested', (sessionId) => ({ sessionId })),
    onRemoveQueuedPrompt: (queuedPromptId) =>
      recordForSession('chat-ui.queuedPromptRemoved', (sessionId) => ({
        sessionId,
        queuedPromptId,
      })),
    onViewTrace: setOpenTraceId,
    onPromptChange: (text) => setDrafts((current) => ({ ...current, [draftKey]: text })),
  };

  return (
    <ChatSurface
      sessions={sessions?.sessions ?? []}
      selectedSessionId={selectedSessionId}
      draft={drafts[draftKey] ?? ''}
      conversation={shownConversation}
      liveReply={
        shownReply === undefined || liveText === undefined
          ? undefined
          : { exchangeId: shownReply.exchangeId, text: liveText, thinking: liveThinking }
      }
      context={contextForSession}
      models={listedModels}
      selectedModel={selectedModel}
      now={new Date()}
      actions={actions}
    >
      {openTraceId === undefined ? null : (
        <LiveTraceDrawer traceId={openTraceId} onClose={() => setOpenTraceId(undefined)} />
      )}
    </ChatSurface>
  );
}

function LiveTraceDrawer({ traceId, onClose }: { traceId: string; onClose: () => void }) {
  const { facts } = useFacts({ traceId });
  return <TraceDrawer facts={facts} isOpen onClose={onClose} />;
}
