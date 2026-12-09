import { defineCapability, defineExtension, z } from '@anvil/sdk';

// Context decides what the model sees: the persona, the conversation and the attachments,
// estimated in tokens and planned against the model's window. The entry shapes repeat the
// sessions extension's; the flows' edge check fails the install when they drift.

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
  return Math.max(1, Math.ceil(text.length / 4));
}

function resolveSessionId(input, ctx) {
  const fromInput = input?.sessionId;
  if (typeof fromInput === 'string' && fromInput !== '') return fromInput;
  const fromTrigger = ctx.triggerFact?.payload?.sessionId;
  if (typeof fromTrigger === 'string' && fromTrigger !== '') return fromTrigger;
  throw new Error('no session id: the input names none and the trigger fact carries none');
}

function messagesFor(entries) {
  const messages = [{ role: 'system', content: PERSONA }];
  for (const entry of entries) {
    if (entry.kind !== 'exchange') continue;
    messages.push({ role: 'user', content: entry.prompt });
    if (entry.reply !== undefined) {
      messages.push({ role: 'assistant', content: entry.reply.text });
    }
  }
  return messages;
}

function layersFor(entries) {
  const history = entries.reduce((total, entry) => {
    if (entry.kind !== 'exchange') return total + estimateTokens(entry.summary);
    return (
      total +
      estimateTokens(entry.prompt) +
      (entry.reply?.text ? estimateTokens(entry.reply.text) : 0)
    );
  }, 0);
  return [
    { name: 'Persona', tokens: estimateTokens(PERSONA) },
    { name: 'History', tokens: history },
    { name: 'Attachments', tokens: 0 },
  ];
}

const contextBuild = defineCapability({
  id: 'context.build',
  description: 'Builds the messages and the token estimate the model receives for one turn.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    history: z.array(conversationEntrySchema),
  }),
  output: z.object({
    model: z.string().min(1),
    messages: z.array(z.object({ role: z.string().min(1), content: z.string() })),
    tokensUsed: z.number().int().min(0),
  }),
  run: async (input) => {
    const messages = messagesFor(input.history);
    return {
      model: MODEL,
      messages,
      tokensUsed: messages.reduce((total, message) => total + estimateTokens(message.content), 0),
    };
  },
});

const contextDescribe = defineCapability({
  id: 'context.describe',
  description:
    'Describes the context plan — the layers, the meter and the model — without sending it.',
  input: z.object({ sessionId: z.string().min(1).optional() }),
  output: z.object({
    sessionId: z.string().min(1),
    model: z.string().min(1),
    windowTokens: z.number().int().positive(),
    layers: z.array(z.object({ name: z.string().min(1), tokens: z.number().int().min(0) })),
    attachments: z.array(
      z.object({ kind: z.enum(['flow', 'fact', 'file']), label: z.string().min(1) }),
    ),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const facts = await ctx.listFacts({ types: ['session.*', 'context.*'], order: 'asc' });
    const entries = foldEntries(facts, sessionId);
    return {
      sessionId,
      model: MODEL,
      windowTokens: WINDOW_TOKENS,
      layers: layersFor(entries),
      attachments: [],
    };
  },
});

const contextCompact = defineCapability({
  id: 'context.compact',
  description:
    'Replaces the turns before a summary with that summary, as a context.compacted fact.',
  input: z.object({ sessionId: z.string().min(1).optional() }),
  output: z.object({
    sessionId: z.string().min(1),
    replaced: z.number().int().min(0),
    summary: z.string(),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const facts = await ctx.listFacts({ types: ['session.*', 'context.*'], order: 'asc' });
    const entries = foldEntries(facts, sessionId);
    const exchanges = entries.filter((entry) => entry.kind === 'exchange');
    const replaced = exchanges.length;
    const summary =
      replaced === 0
        ? 'Nothing to compact yet.'
        : `Compacted ${replaced} exchange${replaced === 1 ? '' : 's'}: ${exchanges
            .map((entry) => entry.prompt)
            .slice(0, 3)
            .join(' / ')}`;
    if (replaced > 0) {
      await ctx.emit({
        type: 'context.compacted',
        payload: { sessionId, replaced, summary },
      });
    }
    return { sessionId, replaced, summary };
  },
});

// The history fold, repeated from the sessions extension: context reads the same facts to
// plan and to compact, and an extension may not import another's module.
function foldEntries(facts, sessionId) {
  const entries = [];
  let current;
  for (const fact of facts) {
    if (fact.payload?.sessionId !== sessionId) continue;
    if (fact.type === 'context.compacted') {
      if (current !== undefined) {
        entries.push(current);
        current = undefined;
      }
      entries.push({
        kind: 'compacted',
        id: `c-${fact.seq}`,
        replaced: fact.payload.replaced ?? 0,
        summary: fact.payload.summary ?? '',
      });
      continue;
    }
    if (fact.type === 'session.prompt.submitted') {
      if (current !== undefined) entries.push(current);
      current = {
        kind: 'exchange',
        id: fact.payload.exchangeId,
        prompt: fact.payload.text,
        promptedAt: fact.time,
        activity: [],
      };
      continue;
    }
    if (current === undefined) continue;
    if (fact.type === 'session.reply.completed') {
      current.reply = { state: 'done', text: fact.payload.text, finishedAt: fact.time };
      entries.push(current);
      current = undefined;
    } else if (fact.type === 'session.reply.failed') {
      current.reply = {
        state: 'failed',
        text: fact.payload.partialText ?? '',
        finishedAt: fact.time,
        reason: fact.payload.reason,
      };
      entries.push(current);
      current = undefined;
    } else if (fact.type === 'session.reply.stopped') {
      current.reply = {
        state: 'stopped',
        text: fact.payload.partialText ?? '',
        finishedAt: fact.time,
      };
      entries.push(current);
      current = undefined;
    }
  }
  if (current !== undefined) entries.push(current);
  return entries;
}

export default defineExtension({
  id: 'anvil.context',
  version: '1.0.0',
  api: '^1',
  capabilities: [contextBuild, contextDescribe, contextCompact],
});
