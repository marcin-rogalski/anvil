import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The local model, proven against a stub: the reply streams in words so the view's attach
// sees chunks arrive, and the outcome fact is recorded by the sessions extension the flow
// wires after this one. omlx replaces this module when its own e2e passes.

const WORD_PAUSE_MS = 40;

function replyFor(messages) {
  const lastUser = [...messages].reverse().find((message) => message.role === 'user');
  return `Echo of "${lastUser?.content ?? ''}" from the local stub.`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const providerChat = defineCapability({
  id: 'provider.chat',
  description: 'Sends the messages to the model and streams the reply.',
  input: z.object({
    model: z.string().min(1),
    messages: z.array(z.object({ role: z.string().min(1), content: z.string() })),
  }),
  output: z.object({
    text: z.string(),
    streamId: z.string().min(1),
  }),
  run: async (input, ctx) => {
    const stream = await ctx.openStream({ kind: 'provider.chat' });
    const text = replyFor(input.messages);
    const words = text.split(' ');
    let wasStopped = false;
    void stream.terminated.then(() => {
      wasStopped = true;
    });
    for (const [index, word] of words.entries()) {
      const winner = await Promise.race([
        sleep(WORD_PAUSE_MS).then(() => 'pause'),
        stream.terminated.then(() => 'stop'),
      ]);
      if (winner === 'stop') break;
      // The view joins chunks with nothing between them, so a chunk carries its own space.
      stream.push(index === 0 ? word : ` ${word}`);
    }
    if (!wasStopped) await stream.close({ kind: 'completed', text });
    return { text, streamId: stream.streamId };
  },
});

const providerStop = defineCapability({
  id: 'provider.stop',
  description: 'Ends a running reply stream early, keeping the partial text.',
  input: z.object({ streamId: z.string().min(1).optional() }),
  output: z.object({ streamId: z.string().min(1), partialText: z.string() }),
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
    // The buffer replays the chunks that arrived, so the partial text is the stopped reply.
    let partialText = '';
    for await (const chunk of ctx.attach(streamId)) {
      partialText += chunk;
    }
    return { streamId, partialText };
  },
});

export default defineExtension({
  id: 'anvil.provider',
  version: '1.0.0',
  api: '^1',
  capabilities: [providerChat, providerStop],
});
