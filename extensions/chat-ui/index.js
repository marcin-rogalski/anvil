import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The module cannot import a second file, so these shapes repeat src/ChatUiPort.ts;
// ChatUiPort.unit.test fails the build when the two drift apart.

const chatSessionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(['idle', 'working', 'needsInput']),
  isUnread: z.boolean(),
  isPinned: z.boolean(),
  updatedAt: z.iso.datetime(),
});

const showSessionsInputSchema = z.object({ sessions: z.array(chatSessionSchema) });

const activityStepSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('thinking'), seconds: z.number().min(0), summary: z.string() }),
  z.object({ kind: z.literal('call'), capability: z.string().min(1), meta: z.string() }),
]);

const finishedReplySchema = z.object({
  state: z.enum(['done', 'stopped', 'failed']),
  text: z.string(),
  thinking: z.string().optional(),
  finishedAt: z.iso.datetime(),
  reason: z.string().min(1).optional(),
});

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

const showConversationInputSchema = z.object({
  sessionId: z.string().min(1),
  entries: z.array(conversationEntrySchema),
  queuedPrompts: z.array(z.object({ id: z.string().min(1), text: z.string() })),
});

const showReplyInputSchema = z.object({
  sessionId: z.string().min(1),
  exchangeId: z.string().min(1),
  streamId: z.string().min(1),
  thinkingStreamId: z.string().min(1).optional(),
});

const showContextInputSchema = z.object({
  sessionId: z.string().min(1),
  model: z.string().min(1),
  windowTokens: z.number().int().positive(),
  layers: z.array(z.object({ name: z.string().min(1), tokens: z.number().int().min(0) })),
  attachments: z.array(
    z.object({ kind: z.enum(['flow', 'fact', 'file']), label: z.string().min(1) }),
  ),
});

const showModelsInputSchema = z.object({
  models: z.array(
    z.object({ model: z.string().min(1), contextTokens: z.number().int().positive() }),
  ),
});

function defineShowCapability(id, description, key, input) {
  return defineCapability({
    id,
    description,
    input,
    output: z.object({}),
    run: (shown, ctx) => {
      ctx.feedViews({ key, data: shown });
      return {};
    },
  });
}

const chatUiReplayPrompt = defineCapability({
  id: 'chat-ui.replayPrompt',
  description:
    "Records the failed exchange's prompt again, so the flow replays the turn on the session's model.",
  input: z.object({
    sessionId: z.string().min(1).optional(),
    exchangeId: z.string().min(1).optional(),
    entries: z.array(conversationEntrySchema),
    model: z.string().min(1).optional(),
    contextTokens: z.number().int().positive().optional(),
  }),
  output: z.object({}),
  run: async (input, ctx) => {
    const trigger = ctx.triggerFact?.payload ?? {};
    const sessionId = input.sessionId ?? trigger.sessionId;
    const exchangeId = input.exchangeId ?? trigger.exchangeId;
    if (typeof sessionId !== 'string' || sessionId === '') {
      throw new Error('no session id: the input names none and the trigger fact carries none');
    }
    if (typeof exchangeId !== 'string' || exchangeId === '') {
      throw new Error('no exchange id: the input names none and the trigger fact carries none');
    }
    const exchange = input.entries.find(
      (entry) => entry.kind === 'exchange' && entry.id === exchangeId,
    );
    if (exchange === undefined) {
      throw new Error(`no exchange ${exchangeId} in the history`);
    }
    const model = typeof input.model === 'string' ? input.model : undefined;
    // A replay while a later turn still works would run a second turn beside it: the
    // replay joins the queue and the drain runs it when the session goes idle.
    const last = input.entries.at(-1);
    const isWorking = last !== undefined && last.kind === 'exchange' && last.reply === undefined;
    await ctx.emit({
      type: isWorking ? 'chat-ui.promptQueued' : 'chat-ui.promptSubmitted',
      payload: {
        sessionId,
        text: exchange.prompt,
        ...(model === undefined ? {} : { model, contextTokens: input.contextTokens }),
      },
    });
    return {};
  },
});

const chatUiSubmitQueuedPrompt = defineCapability({
  id: 'chat-ui.submitQueuedPrompt',
  description: 'Records the queued prompt the drain popped, so the flow runs the turn.',
  input: z.object({
    sessionId: z.string().min(1),
    text: z.string().optional(),
    model: z.string().min(1).optional(),
    contextTokens: z.number().int().positive().optional(),
  }),
  output: z.object({}),
  run: async (input, ctx) => {
    // The drain found no queued prompt: the turn that ended had nothing waiting for it.
    if (input.text === undefined) return {};
    await ctx.emit({
      type: 'chat-ui.promptSubmitted',
      payload: {
        sessionId: input.sessionId,
        text: input.text,
        ...(input.model === undefined
          ? {}
          : { model: input.model, contextTokens: input.contextTokens }),
      },
    });
    return {};
  },
});

export default defineExtension({
  id: 'anvil.chat-ui',
  version: '1.0.0',
  api: '^1',
  capabilities: [
    defineShowCapability(
      'chat-ui.showSessions',
      'Shows the session list in the open chat views.',
      'sessions',
      showSessionsInputSchema,
    ),
    defineShowCapability(
      'chat-ui.showConversation',
      'Shows one session’s conversation in the open chat views.',
      'conversation',
      showConversationInputSchema,
    ),
    defineShowCapability(
      'chat-ui.showReply',
      'Streams a reply and its reasoning into its exchange in the open chat views.',
      'reply',
      showReplyInputSchema,
    ),
    defineShowCapability(
      'chat-ui.showContext',
      'Shows the context plan, the model and the attachments in the open chat views.',
      'context',
      showContextInputSchema,
    ),
    defineShowCapability(
      'chat-ui.showModels',
      'Shows the models the provider serves in the open chat views.',
      'models',
      showModelsInputSchema,
    ),
    chatUiReplayPrompt,
    chatUiSubmitQueuedPrompt,
  ],
});
