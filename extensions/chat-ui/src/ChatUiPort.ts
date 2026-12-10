import { z } from '@anvil/sdk';

// The chat UI's own port. A flow feeds it through the show capabilities and reacts to the
// facts it records; index.js declares the same shapes, and ChatUiPort.unit.test keeps them equal.

export const CHAT_UI_EXTENSION_ID = 'anvil.chat-ui';

const chatSessionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(['idle', 'working', 'needsInput']),
  isUnread: z.boolean(),
  isPinned: z.boolean(),
  updatedAt: z.iso.datetime(),
});

export type ChatSession = z.infer<typeof chatSessionSchema>;

export const sessionSearchResultSchema = chatSessionSchema.extend({ snippet: z.string() });

export type SessionSearchResult = z.infer<typeof sessionSearchResultSchema>;

export const showSessionsInputSchema = z.object({ sessions: z.array(chatSessionSchema) });

export type ShowSessionsInput = z.infer<typeof showSessionsInputSchema>;

const activityStepSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('thinking'), seconds: z.number().min(0), summary: z.string() }),
  z.object({ kind: z.literal('call'), capability: z.string().min(1), meta: z.string() }),
]);

export type ActivityStep = z.infer<typeof activityStepSchema>;

const finishedReplySchema = z.object({
  state: z.enum(['done', 'stopped', 'failed']),
  text: z.string(),
  thinking: z.string().optional(),
  finishedAt: z.iso.datetime(),
  reason: z.string().min(1).optional(),
});

export type FinishedReply = z.infer<typeof finishedReplySchema>;

const toolCallSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  arguments: z.record(z.string(), z.unknown()),
});

const toolResultSchema = z.object({
  callId: z.string().min(1),
  state: z.enum(['completed', 'failed']),
  text: z.string().optional(),
  reason: z.string().min(1).optional(),
});

const toolHopSchema = z.object({
  text: z.string(),
  calls: z.array(toolCallSchema),
  results: z.array(toolResultSchema),
});

export type ToolHop = z.infer<typeof toolHopSchema>;

const conversationEntrySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('exchange'),
    id: z.string().min(1),
    prompt: z.string(),
    promptedAt: z.iso.datetime(),
    workedSeconds: z.number().min(0).optional(),
    activity: z.array(activityStepSchema),
    hops: z.array(toolHopSchema).optional(),
    reply: finishedReplySchema.optional(),
    traceId: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal('compacted'),
    id: z.string().min(1),
    replaced: z.number().int().min(1),
    summary: z.string(),
  }),
]);

export type ConversationEntry = z.infer<typeof conversationEntrySchema>;

export const showConversationInputSchema = z.object({
  sessionId: z.string().min(1),
  entries: z.array(conversationEntrySchema),
  queuedPrompts: z.array(z.object({ id: z.string().min(1), text: z.string() })),
});

export type ShowConversationInput = z.infer<typeof showConversationInputSchema>;

export const showReplyInputSchema = z.object({
  sessionId: z.string().min(1),
  exchangeId: z.string().min(1),
  streamId: z.string().min(1),
  thinkingStreamId: z.string().min(1).optional(),
});

export const showContextInputSchema = z.object({
  sessionId: z.string().min(1),
  model: z.string().min(1),
  windowTokens: z.number().int().positive(),
  layers: z.array(z.object({ name: z.string().min(1), tokens: z.number().int().min(0) })),
  attachments: z.array(
    z.object({ kind: z.enum(['flow', 'fact', 'file']), label: z.string().min(1) }),
  ),
});

export type ShowContextInput = z.infer<typeof showContextInputSchema>;

export const showModelsInputSchema = z.object({
  models: z.array(
    z.object({ model: z.string().min(1), contextTokens: z.number().int().positive() }),
  ),
});

export type ShowModelsInput = z.infer<typeof showModelsInputSchema>;
export type ChatModel = ShowModelsInput['models'][number];

/** The key each show capability feeds the view under, by capability id. */
export const CHAT_UI_FEEDS = {
  'chat-ui.showSessions': { key: 'sessions', schema: showSessionsInputSchema },
  'chat-ui.showConversation': { key: 'conversation', schema: showConversationInputSchema },
  'chat-ui.showReply': { key: 'reply', schema: showReplyInputSchema },
  'chat-ui.showContext': { key: 'context', schema: showContextInputSchema },
  'chat-ui.showModels': { key: 'models', schema: showModelsInputSchema },
} as const;

/** What the view records for flows to react to, by fact type. */
export interface ChatUiFactPayloads {
  'chat-ui.opened': Record<string, never>;
  'chat-ui.promptSubmitted': {
    sessionId?: string;
    text: string;
    model?: string;
    contextTokens?: number;
  };
  'chat-ui.promptQueued': {
    sessionId: string;
    text: string;
    model?: string;
    contextTokens?: number;
  };
  'chat-ui.modelSelected': { sessionId: string; model: string; contextTokens: number };
  'chat-ui.stopRequested': { sessionId: string; exchangeId: string; streamId: string };
  'chat-ui.sessionSelected': { sessionId: string };
  'chat-ui.pinToggled': { sessionId: string; isPinned: boolean };
  'chat-ui.renameRequested': { sessionId: string; title: string };
  'chat-ui.archiveRequested': { sessionId: string };
  'chat-ui.retryRequested': { sessionId: string; exchangeId: string };
  'chat-ui.compactRequested': { sessionId: string };
  'chat-ui.queuedPromptRemoved': { sessionId: string; queuedPromptId: string };
}
