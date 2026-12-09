import { defineCapability, defineExtension, z } from '@anvil/sdk';

const contextBuild = defineCapability({
  id: 'context.build',
  description: 'Builds the context plan for the model.',
  input: z.object({
    sessionId: z.string(),
    model: z.string(),
    windowTokens: z.number().int().positive(),
  }),
  output: z.object({
    model: z.string(),
    messages: z.array(z.object({ role: z.string(), content: z.string() })),
    tokensUsed: z.number().int(),
  }),
  run: async (input, ctx) => {
    // For now, return a minimal plan; the full implementation will read session history.
    return {
      model: input.model,
      messages: [{ role: 'user', content: 'Hello' }],
      tokensUsed: 10,
    };
  },
});

const contextDescribe = defineCapability({
  id: 'context.describe',
  description: 'Describes the context plan without sending it.',
  input: z.object({ sessionId: z.string() }),
  output: z.object({
    layers: z.array(z.object({ name: z.string(), tokens: z.number().int() })),
    windowTokens: z.number().int().positive(),
  }),
  run: async (input, ctx) => {
    // For now, return a minimal description.
    return {
      layers: [
        { name: 'Persona', tokens: 100 },
        { name: 'History', tokens: 500 },
      ],
      windowTokens: 2048,
    };
  },
});

export default defineExtension({
  id: 'anvil.context',
  version: '1.0.0',
  api: '^1',
  capabilities: [contextBuild, contextDescribe],
});
