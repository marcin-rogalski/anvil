import { defineCapability, defineExtension, z } from '@anvil/sdk';

// Context decides what the model sees: the persona, the conversation and the attachments,
// estimated in tokens and planned against the model's window. The history arrives from the
// flow; the entry shapes repeat the sessions extension's, and the edge check catches drift.

const MODEL = 'anvil-stub';
const WINDOW_TOKENS = 8192;
const PERSONA =
  'You are Anvil, a local desktop core. Answer plainly and briefly, and say when you do not know.';

const activityStepSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('thinking'), seconds: z.number().min(0), summary: z.string() }),
  z.object({ kind: z.literal('call'), capability: z.string().min(1), meta: z.string() }),
]);

const finishedReplySchema = z.object({
  state: z.enum(['done', 'stopped', 'failed']),
  text: z.string(),
  finishedAt: z.iso.datetime(),
  reason: z.string().min(1).optional(),
});

const conversationEntrySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('exchange'),
    id: z.string().min(1),
    prompt: z.string(),
    promptedAt: z.iso.datetime(),
    workedSeconds: z.number().min(0).optional(),
    activity: z.array(activityStepSchema),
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

// Four characters to a token: the estimate the meter and the plan share, so what the meter
// shows and what the provider receives are the same numbers.
function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

function resolveSessionId(input, ctx) {
  const fromInput = input?.sessionId;
  if (typeof fromInput === 'string' && fromInput !== '') return fromInput;
  const fromTrigger = ctx.triggerFact?.payload?.sessionId;
  if (typeof fromTrigger === 'string' && fromTrigger !== '') return fromTrigger;
  throw new Error('no session id: the input names none and the trigger fact carries none');
}

// A compaction replaces every exchange before it, so the plan starts at the last one.
function listPlannedEntries(history) {
  const lastCompaction = history.findLastIndex((entry) => entry.kind === 'compacted');
  return lastCompaction === -1 ? history : history.slice(lastCompaction);
}

function listHistoryMessages(history) {
  const messages = [];
  for (const entry of listPlannedEntries(history)) {
    if (entry.kind === 'compacted') {
      messages.push({ role: 'system', content: `Earlier in this session: ${entry.summary}` });
      continue;
    }
    messages.push({ role: 'user', content: entry.prompt });
    if (entry.reply !== undefined && entry.reply.text !== '') {
      messages.push({ role: 'assistant', content: entry.reply.text });
    }
  }
  return messages;
}

function calculateMessageTokens(messages) {
  return messages.reduce((total, message) => total + estimateTokens(message.content), 0);
}

function summariseExchanges(exchanges) {
  return `Compacted ${exchanges.length} exchange${exchanges.length === 1 ? '' : 's'}: ${exchanges
    .map((entry) => entry.prompt)
    .slice(0, 3)
    .join(' / ')}`;
}

// The compaction a plan that no longer fits needs: the turns before the one in flight,
// summarised, with that turn kept so the model still sees the question it must answer.
async function compactToFit(history, sessionId, ctx) {
  const exchanges = listPlannedEntries(history).filter((entry) => entry.kind === 'exchange');
  const current = exchanges.at(-1);
  const older = exchanges.slice(0, -1);
  if (current === undefined || older.length === 0) return undefined;
  const summary = summariseExchanges(older);
  await ctx.emit({
    type: 'context.compacted',
    payload: { sessionId, replaced: older.length, summary, keptExchangeId: current.id },
  });
  return listHistoryMessages([{ kind: 'compacted', summary }, current]);
}

const historyInput = z.array(conversationEntrySchema);

const contextBuild = defineCapability({
  id: 'context.build',
  description:
    'Builds the messages and the token estimate the named model receives for one turn, compacting the session when the plan no longer fits its window.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    history: historyInput,
    model: z.string().min(1).optional(),
    windowTokens: z.number().int().positive().optional(),
  }),
  output: z.object({
    model: z.string().min(1),
    messages: z.array(z.object({ role: z.string().min(1), content: z.string() })),
    tokensUsed: z.number().int().min(0),
  }),
  run: async (input, ctx) => {
    // The session's model and window when the flow names them, the extension's own when not.
    const model = input.model ?? MODEL;
    const windowTokens = input.windowTokens ?? WINDOW_TOKENS;
    const persona = { role: 'system', content: PERSONA };
    let messages = [persona, ...listHistoryMessages(input.history)];
    if (calculateMessageTokens(messages) > windowTokens) {
      const compacted = await compactToFit(input.history, resolveSessionId(input, ctx), ctx);
      if (compacted !== undefined) messages = [persona, ...compacted];
    }
    return { model, messages, tokensUsed: calculateMessageTokens(messages) };
  },
});

const contextDescribe = defineCapability({
  id: 'context.describe',
  description:
    'Describes the context plan — the layers, the meter and the model — without sending it.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    history: historyInput,
    model: z.string().min(1).optional(),
    windowTokens: z.number().int().positive().optional(),
  }),
  output: z.object({
    sessionId: z.string().min(1),
    model: z.string().min(1),
    windowTokens: z.number().int().positive(),
    layers: z.array(z.object({ name: z.string().min(1), tokens: z.number().int().min(0) })),
    attachments: z.array(
      z.object({ kind: z.enum(['flow', 'fact', 'file']), label: z.string().min(1) }),
    ),
  }),
  run: async (input, ctx) => ({
    sessionId: resolveSessionId(input, ctx),
    model: input.model ?? MODEL,
    windowTokens: input.windowTokens ?? WINDOW_TOKENS,
    layers: [
      { name: 'Persona', tokens: estimateTokens(PERSONA) },
      { name: 'History', tokens: calculateMessageTokens(listHistoryMessages(input.history)) },
      { name: 'Attachments', tokens: 0 },
    ],
    attachments: [],
  }),
});

const contextCompact = defineCapability({
  id: 'context.compact',
  description:
    'Replaces the turns since the last compaction with a summary, as a context.compacted fact.',
  input: z.object({ sessionId: z.string().min(1).optional(), history: historyInput }),
  output: z.object({
    sessionId: z.string().min(1),
    replaced: z.number().int().min(0),
    summary: z.string(),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const exchanges = listPlannedEntries(input.history).filter(
      (entry) => entry.kind === 'exchange',
    );
    const replaced = exchanges.length;
    const summary = replaced === 0 ? 'Nothing to compact yet.' : summariseExchanges(exchanges);
    if (replaced > 0) {
      await ctx.emit({
        type: 'context.compacted',
        payload: { sessionId, replaced, summary },
      });
    }
    return { sessionId, replaced, summary };
  },
});

export default defineExtension({
  id: 'anvil.context',
  version: '1.0.0',
  api: '^1',
  capabilities: [contextBuild, contextDescribe, contextCompact],
});
