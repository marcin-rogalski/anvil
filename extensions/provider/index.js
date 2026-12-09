import { defineCapability, defineExtension, z } from '@anvil/sdk';

const providerChat = defineCapability({
  id: 'provider.chat',
  description: 'Sends a completion request to the model.',
  input: z.object({
    model: z.string(),
    messages: z.array(z.object({ role: z.string(), content: z.string() })),
  }),
  output: z.object({
    text: z.string(),
    streamId: z.string().optional(),
  }),
  run: async (input, ctx) => {
    // For now, return a stub response; the real implementation will stream from omlx.
    const stream = await ctx.openStream({ kind: 'provider.chat' });
    const text = `Stub response for ${input.model}`;
    stream.push(text);
    await stream.close({ kind: 'completed', text });
    return { text, streamId: stream.streamId };
  },
});

export default defineExtension({
  id: 'anvil.provider',
  version: '1.0.0',
  api: '^1',
  capabilities: [providerChat],
});
