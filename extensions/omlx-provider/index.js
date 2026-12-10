import { defineCapability, defineExtension, z } from '@anvil/sdk';

// oMLX answers an OpenAI-shaped API; the reply arrives as server-sent events, and the
// registry owns the stream's terminal fact. The base URL is the extension's setting.

const settingsSchema = z.object({
  baseUrl: z.url().default('http://127.0.0.1:8099'),
});

// A reply keeps streaming after startReply returns; awaitReply collects how it ended.
const runningReplies = new Map();

// The calls a reply ended with, kept beside the running reply: the stream carries text,
// and the calls are the model's request, answered through awaitReply's terminal outcome.
const replyToolCalls = new Map();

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

function findDeltas(event) {
  if (!event.startsWith('data: ')) return undefined;
  const payload = event.slice(6);
  if (payload === '[DONE]') return null;
  try {
    const choice = JSON.parse(payload).choices?.[0];
    return {
      content: choice?.delta?.content,
      reasoning: choice?.delta?.reasoning_content,
      toolCalls: choice?.delta?.tool_calls,
    };
  } catch {
    return undefined;
  }
}

// One call's fragments arrive split across deltas: the id and name land whole, the
// arguments string arrives piece by piece and parses only once the call is complete.
function collectToolCallFragments(collected, fragments) {
  for (const fragment of fragments ?? []) {
    const at = typeof fragment.index === 'number' ? fragment.index : 0;
    const current = collected.get(at) ?? { id: '', name: '', arguments: '' };
    if (typeof fragment.id === 'string' && fragment.id !== '') current.id = fragment.id;
    if (typeof fragment.function?.name === 'string' && fragment.function.name !== '') {
      current.name = fragment.function.name;
    }
    if (typeof fragment.function?.arguments === 'string') {
      current.arguments += fragment.function.arguments;
    }
    collected.set(at, current);
  }
}

function parseCallArguments(raw, ctx) {
  if (raw === '') return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    ctx.logger.warn('a tool call carried arguments that did not parse', { raw });
    return {};
  }
}

// The wire is the vendor's: OpenAI shapes take tool_calls on the assistant message and
// tool_call_id on the result, and the arguments travel as a JSON string.
function toWireMessages(messages) {
  return messages.map((message) => {
    if (message.toolCalls !== undefined) {
      return {
        role: message.role,
        content: message.content === '' ? null : message.content,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.arguments) },
        })),
      };
    }
    if (message.toolCallId !== undefined) {
      return { role: message.role, tool_call_id: message.toolCallId, content: message.content };
    }
    return { role: message.role, content: message.content };
  });
}

// Speaks the reply into the stream as the server sends it, and answers how it ended. A
// cancelled stream is already terminal: the loop notices through `terminated` and leaves
// the registry's outcome alone, because a second close would record a second terminal.
// The reasoning rides a second stream, closed on every path so no view waits on it forever.
async function speakReply(baseUrl, stream, thinkingStream, input, ctx) {
  let spoken = '';
  let thought = '';
  let wasStopped = false;
  void stream.terminated.then(() => {
    wasStopped = true;
  });
  const stopThinking = () => thinkingStream.close({ kind: 'completed', text: thought });
  const endedWith = (state, text, reason) => ({
    state,
    text,
    ...(thought === '' ? {} : { thinking: thought }),
    ...(reason === undefined ? {} : { reason }),
  });
  try {
    const response = await Promise.race([
      fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: input.model,
          messages: toWireMessages(input.messages),
          stream: true,
          ...(input.tools === undefined || input.tools.length === 0 ? {} : { tools: input.tools }),
        }),
        signal: ctx.signal,
      }),
      stream.terminated.then(() => null),
    ]);
    if (response === null) {
      await stopThinking();
      return endedWith('stopped', spoken);
    }
    if (!response.ok) {
      throw new Error(`oMLX answered ${response.status}`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const collectedCalls = new Map();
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
        const deltas = findDeltas(event);
        if (deltas === null) {
          finished = true;
          break;
        }
        if (typeof deltas?.reasoning === 'string' && deltas.reasoning !== '') {
          thinkingStream.push(deltas.reasoning);
          thought += deltas.reasoning;
        }
        if (typeof deltas?.content === 'string' && deltas.content !== '') {
          stream.push(deltas.content);
          spoken += deltas.content;
        }
        collectToolCallFragments(collectedCalls, deltas?.toolCalls);
      }
      if (finished) break;
    }
    if (wasStopped) {
      await reader.cancel().catch(() => {});
      await stopThinking();
      return endedWith('stopped', spoken);
    }
    const calls = [...collectedCalls.entries()]
      .sort((left, right) => left[0] - right[0])
      .map(([index, call]) => ({
        id: call.id === '' ? `call-${index}` : call.id,
        name: call.name,
        arguments: parseCallArguments(call.arguments, ctx),
      }));
    if (calls.length > 0) {
      replyToolCalls.set(stream.streamId, calls);
    }
    await stream.close({ kind: 'completed', text: spoken });
    await stopThinking();
    return endedWith('completed', spoken);
  } catch (error) {
    if (wasStopped || ctx.signal.aborted) {
      await stopThinking();
      return endedWith('stopped', spoken);
    }
    const reason = error instanceof Error ? error.message : String(error);
    await stream.close({ kind: 'failed', error: 'provider', reason });
    await stopThinking();
    return endedWith('failed', spoken, reason);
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
  description:
    'Sends the messages to the model and answers at once with the reply stream id and the reasoning stream id.',
  input: z.object({
    model: z.string().min(1),
    messages: z.array(
      z.object({
        role: z.string().min(1),
        content: z.string(),
        toolCalls: z
          .array(
            z.object({
              id: z.string().min(1),
              name: z.string().min(1),
              arguments: z.record(z.string(), z.unknown()),
            }),
          )
          .optional(),
        toolCallId: z.string().min(1).optional(),
      }),
    ),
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
  output: z.object({
    streamId: z.string().min(1),
    thinkingStreamId: z.string().min(1),
  }),
  run: async (input, ctx) => {
    const { baseUrl } = settingsSchema.parse(ctx.settings ?? {});
    const stream = await ctx.openStream({ kind: 'provider.reply' });
    const thinkingStream = await ctx.openStream({ kind: 'provider.thinking' });
    runningReplies.set(stream.streamId, speakReply(baseUrl, stream, thinkingStream, input, ctx));
    return { streamId: stream.streamId, thinkingStreamId: thinkingStream.streamId };
  },
});

const providerAwaitReply = defineCapability({
  id: 'provider.awaitReply',
  description:
    'Waits for a reply stream to end, and answers its text, the reasoning it thought, the calls it ended with, and how it ended.',
  input: z.object({ streamId: z.string().min(1) }),
  output: z.object({
    state: z.enum(['completed', 'stopped', 'failed', 'toolCalls']),
    text: z.string(),
    thinking: z.string().optional(),
    calls: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          arguments: z.record(z.string(), z.unknown()),
        }),
      )
      .optional(),
    reason: z.string().min(1).optional(),
  }),
  run: async (input) => {
    const outcome = runningReplies.get(input.streamId);
    if (outcome === undefined) {
      throw new Error(`no reply is running on stream ${input.streamId}`);
    }
    try {
      const result = await outcome;
      const calls = replyToolCalls.get(input.streamId);
      if (calls !== undefined && result.state === 'completed') {
        return {
          state: 'toolCalls',
          text: result.text,
          ...(result.thinking === undefined ? {} : { thinking: result.thinking }),
          calls,
        };
      }
      return result;
    } finally {
      runningReplies.delete(input.streamId);
      replyToolCalls.delete(input.streamId);
    }
  },
});

const providerSummarise = defineCapability({
  id: 'provider.summarise',
  description:
    'Asks the model for one short piece of text — a compaction summary — and answers it. An empty prompt asks nothing and answers empty.',
  input: z.object({
    model: z.string().min(1),
    prompt: z.string(),
  }),
  output: z.object({ summary: z.string() }),
  run: async (input, ctx) => {
    if (input.prompt === '') return { summary: '' };
    const { baseUrl } = settingsSchema.parse(ctx.settings ?? {});
    try {
      const response = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: input.model,
          messages: [{ role: 'user', content: input.prompt }],
          stream: false,
        }),
        signal: ctx.signal,
      });
      if (!response.ok) throw new Error(`oMLX answered ${response.status}`);
      const body = await response.json();
      const summary = body.choices?.[0]?.message?.content;
      return { summary: typeof summary === 'string' ? summary.trim() : '' };
    } catch (error) {
      // A summary that fails to write must not fail the turn: the compaction falls back
      // to the mechanical summary the context extension builds on its own.
      if (!ctx.signal.aborted) {
        ctx.logger.warn('the summarisation call failed; the compaction will fall back', {
          reason: error instanceof Error ? error.message : String(error),
        });
      }
      return { summary: '' };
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
  capabilities: [
    providerListModels,
    providerStartReply,
    providerAwaitReply,
    providerSummarise,
    providerStop,
  ],
});
