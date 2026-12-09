import { defineCapability, defineExtension, z } from '@anvil/sdk';

// oMLX answers an OpenAI-shaped API; the reply arrives as server-sent events, and the
// registry owns the stream's terminal fact. The base URL is the extension's setting.

const settingsSchema = z.object({
  baseUrl: z.url().default('http://127.0.0.1:8099'),
});

// A reply keeps streaming after startReply returns; awaitReply collects how it ended.
const runningReplies = new Map();

// Only the models that can answer a chat belong in the picker; embedding and audio
// models are listed by the server too.
const CHAT_MODEL_TYPES = new Set(['llm', 'vlm']);

function parseSseEvents(buffer) {
  const events = [];
  let rest = buffer;
  let boundary = rest.indexOf('\n\n');
  while (boundary !== -1) {
    events.push(rest.slice(0, boundary).trim());
    rest = rest.slice(boundary + 2);
    boundary = rest.indexOf('\n\n');
  }
  return { events, rest };
}

function findDelta(event) {
  if (!event.startsWith('data: ')) return undefined;
  const payload = event.slice(6);
  if (payload === '[DONE]') return null;
  try {
    return JSON.parse(payload).choices?.[0]?.delta?.content;
  } catch {
    return undefined;
  }
}

// Speaks the reply into the stream as the server sends it, and answers how it ended. A
// cancelled stream is already terminal: the loop notices through `terminated` and leaves
// the registry's outcome alone, because a second close would record a second terminal.
async function speakReply(baseUrl, stream, input, ctx) {
  let spoken = '';
  let wasStopped = false;
  void stream.terminated.then(() => {
    wasStopped = true;
  });
  try {
    const response = await Promise.race([
      fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: input.model,
          messages: input.messages,
          stream: true,
          ...(input.tools === undefined || input.tools.length === 0 ? {} : { tools: input.tools }),
        }),
        signal: ctx.signal,
      }),
      stream.terminated.then(() => null),
    ]);
    if (response === null) return { state: 'stopped', text: spoken };
    if (!response.ok) {
      throw new Error(`oMLX answered ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finished = false;
    while (!wasStopped) {
      const next = await Promise.race([reader.read(), stream.terminated.then(() => null)]);
      if (next === null) break;
      const { done, value } = next;
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseSseEvents(buffer);
      buffer = rest;
      for (const event of events) {
        const delta = findDelta(event);
        if (delta === null) {
          finished = true;
          break;
        }
        if (typeof delta === 'string' && delta !== '') {
          stream.push(delta);
          spoken += delta;
        }
      }
      if (finished) break;
    }
    if (wasStopped) {
      await reader.cancel().catch(() => {});
      return { state: 'stopped', text: spoken };
    }
    await stream.close({ kind: 'completed', text: spoken });
    return { state: 'completed', text: spoken };
  } catch (error) {
    if (wasStopped || ctx.signal.aborted) {
      return { state: 'stopped', text: spoken };
    }
    const reason = error instanceof Error ? error.message : String(error);
    await stream.close({ kind: 'failed', error: 'provider', reason });
    return { state: 'failed', text: spoken, reason };
  }
}

const providerListModels = defineCapability({
  id: 'provider.listModels',
  description: 'Lists the models oMLX serves that can chat, with their context sizes.',
  input: z.object({}),
  output: z.object({
    models: z.array(
      z.object({ model: z.string().min(1), contextTokens: z.number().int().positive() }),
    ),
  }),
  run: async (_input, ctx) => {
    const { baseUrl } = settingsSchema.parse(ctx.settings ?? {});
    const response = await fetch(`${baseUrl}/v1/models`);
    if (!response.ok) {
      throw new Error(`oMLX answered ${response.status}`);
    }
    const listed = await response.json();
    const data = Array.isArray(listed.data) ? listed.data : [];
    const models = [];
    for (const entry of data) {
      if (
        typeof entry?.id !== 'string' ||
        !CHAT_MODEL_TYPES.has(entry.model_type) ||
        typeof entry.max_model_len !== 'number'
      ) {
        continue;
      }
      models.push({ model: entry.id, contextTokens: entry.max_model_len });
    }
    return { models };
  },
});

const providerStartReply = defineCapability({
  id: 'provider.startReply',
  description: 'Sends the messages to the model and answers at once with the reply stream.',
  input: z.object({
    model: z.string().min(1),
    messages: z.array(z.object({ role: z.string().min(1), content: z.string() })),
    tools: z
      .array(
        z.object({
          type: z.literal('function'),
          function: z.object({
            name: z.string().min(1),
            description: z.string().optional(),
            parameters: z.record(z.string(), z.unknown()).optional(),
          }),
        }),
      )
      .optional(),
  }),
  output: z.object({ streamId: z.string().min(1) }),
  run: async (input, ctx) => {
    const { baseUrl } = settingsSchema.parse(ctx.settings ?? {});
    const stream = await ctx.openStream({ kind: 'provider.reply' });
    runningReplies.set(stream.streamId, speakReply(baseUrl, stream, input, ctx));
    return { streamId: stream.streamId };
  },
});

const providerAwaitReply = defineCapability({
  id: 'provider.awaitReply',
  description: 'Waits for a reply stream to end, and answers its text and how it ended.',
  input: z.object({ streamId: z.string().min(1) }),
  output: z.object({
    state: z.enum(['completed', 'stopped', 'failed']),
    text: z.string(),
    reason: z.string().min(1).optional(),
  }),
  run: async (input) => {
    const outcome = runningReplies.get(input.streamId);
    if (outcome === undefined) {
      throw new Error(`no reply is running on stream ${input.streamId}`);
    }
    try {
      return await outcome;
    } finally {
      runningReplies.delete(input.streamId);
    }
  },
});

const providerStop = defineCapability({
  id: 'provider.stop',
  description: 'Ends a running reply stream early; the turn records the partial text.',
  input: z.object({ streamId: z.string().min(1).optional() }),
  output: z.object({ streamId: z.string().min(1) }),
  run: async (input, ctx) => {
    const streamId = input.streamId ?? ctx.triggerFact?.payload?.streamId;
    if (streamId === undefined) {
      throw new Error('no stream id: the input names none and the trigger fact carries none');
    }
    try {
      await ctx.cancel(streamId, 'the person stopped the reply');
    } catch {
      // A reply that ended as the stop landed is already over: stopping it is a no-op.
    }
    return { streamId };
  },
});

export default defineExtension({
  id: 'omlx.provider',
  version: '1.0.0',
  api: '^1',
  settings: settingsSchema,
  capabilities: [providerListModels, providerStartReply, providerAwaitReply, providerStop],
});
