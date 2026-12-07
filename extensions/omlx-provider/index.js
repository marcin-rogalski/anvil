import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The plan the context builder emits and every chat provider consumes. Mirrored
// structurally across extensions: a manifest module cannot import another's schemas.
const contextPlanSchema = z.object({
  model: z.string(),
  messages: z.array(
    z.object({
      role: z.enum(['system', 'user', 'assistant']),
      content: z.string(),
    }),
  ),
});

// The ContextProfile as data: what the context builder shapes a plan around.
const contextProfileSchema = z.object({
  model: z.string(),
  modelRef: z.string(),
  contextWindow: z.number(),
  capabilities: z.array(z.string()),
  preferences: z.object({}),
});

const settingsSchema = z.object({
  baseUrl: z
    .url()
    .default('http://127.0.0.1:8099')
    .describe('Base URL of the oMLX server; the local default when unset'),
});

// Every oMLX model answers through this one capability: modelRef is the Anvil capability
// id, so switching providers means switching extensions, not models.
const MODEL_REF = 'provider.chat';

async function fetchModels(baseUrl) {
  const response = await fetch(`${baseUrl}/v1/models`);
  if (!response.ok) {
    throw new Error(`oMLX answered ${response.status}`);
  }
  const body = await response.json();
  if (!Array.isArray(body.data)) {
    throw new Error('oMLX returned no model list');
  }
  return body.data;
}

function toProfile(model) {
  return {
    model: model.id,
    modelRef: MODEL_REF,
    contextWindow: model.max_model_len,
    capabilities: [model.model_type],
    preferences: {},
  };
}

const listModels = defineCapability({
  id: 'provider.listModels',
  description: 'Lists the models oMLX serves, each as a context profile.',
  input: z.object({}),
  output: z.object({ models: z.array(contextProfileSchema) }),
  run: async (_input, ctx) => {
    const settings = settingsSchema.parse(ctx.settings ?? {});
    const models = await fetchModels(settings.baseUrl);
    return { models: models.map(toProfile) };
  },
});

const describeModel = defineCapability({
  id: 'provider.describeModel',
  description: 'Returns the context profile of one model.',
  input: z.object({ model: z.string() }),
  output: contextProfileSchema,
  run: async (input, ctx) => {
    const settings = settingsSchema.parse(ctx.settings ?? {});
    const models = await fetchModels(settings.baseUrl);
    const found = models.find((model) => model.id === input.model);
    if (found === undefined) {
      throw new Error(`oMLX serves no model "${input.model}"`);
    }
    return toProfile(found);
  },
});

const chat = defineCapability({
  id: 'provider.chat',
  description: 'Streams a chat completion for the planned messages.',
  input: z.object({ plan: contextPlanSchema, modelRef: z.string() }),
  output: z.object({ streamId: z.string(), text: z.string(), modelRef: z.string() }),
  run: async (input, ctx) => {
    const settings = settingsSchema.parse(ctx.settings ?? {});
    const stream = await ctx.openStream({ kind: 'reply' });
    let text = '';
    try {
      const response = await fetch(`${settings.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: input.plan.model,
          messages: input.plan.messages,
          stream: true,
        }),
        signal: ctx.signal,
      });
      if (!response.ok) {
        throw new Error(`oMLX answered ${response.status}`);
      }
      // SSE: one "data: {json}" line per event, "[DONE]" ends the stream. A chunk may
      // split a line, so the buffer carries the remainder to the next iteration.
      const decoder = new TextDecoder();
      let buffer = '';
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const line = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');
          if (!line.startsWith('data: ')) {
            continue;
          }
          const payload = line.slice(6);
          if (payload === '[DONE]') {
            continue;
          }
          const delta = JSON.parse(payload).choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta !== '') {
            text += delta;
            stream.push(delta);
          }
        }
      }
      await stream.close({ kind: 'completed', text });
      return { streamId: stream.streamId, text, modelRef: input.modelRef };
    } catch (error) {
      if (ctx.signal.aborted) {
        // Cancellation wrote the terminal through the registry; closing here too would
        // record a second outcome for one stream.
        return { streamId: stream.streamId, text, modelRef: input.modelRef };
      }
      const message = error instanceof Error ? error.message : String(error);
      await stream.close({ kind: 'failed', error: message, reason: 'providerError' });
      throw error;
    }
  },
});

export default defineExtension({
  id: 'omlx.provider',
  version: '1.0.0',
  api: '^1',
  settings: settingsSchema,
  capabilities: [listModels, describeModel, chat],
});
