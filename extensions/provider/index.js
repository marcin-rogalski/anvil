import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The local model, proven against a stub: the reply streams in words so the view's attach
// sees chunks arrive, and the outcome fact is recorded by the sessions extension the flow
// wires after this one. omlx replaces this module when its own e2e passes.

const WORD_PAUSE_MS = 40;

// A reply keeps speaking after startReply returns; awaitReply collects how it ended.
const runningReplies = new Map();

function replyFor(messages) {
  const lastUser = [...messages].reverse().find((message) => message.role === 'user');
  return `Echo of "${lastUser?.content ?? ''}" from the local stub.`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function speakReply(stream, text) {
  let isStopped = false;
  void stream.terminated.then(() => {
    isStopped = true;
  });
  let spoken = '';
  try {
    for (const [index, word] of text.split(' ').entries()) {
      await Promise.race([sleep(WORD_PAUSE_MS), stream.terminated]);
      if (isStopped) return { state: 'stopped', text: spoken };
      // The view joins chunks with nothing between them, so a chunk carries its own space.
      const chunk = index === 0 ? word : ` ${word}`;
      stream.push(chunk);
      spoken += chunk;
    }
    await stream.close({ kind: 'completed', text });
    return { state: 'completed', text };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (!isStopped) await stream.close({ kind: 'failed', error: 'provider', reason });
    return { state: 'failed', text: spoken, reason };
  }
}

const providerStartReply = defineCapability({
  id: 'provider.startReply',
  description: 'Sends the messages to the model and answers at once with the reply stream.',
  input: z.object({
    model: z.string().min(1),
    messages: z.array(z.object({ role: z.string().min(1), content: z.string() })),
  }),
  output: z.object({ streamId: z.string().min(1) }),
  run: async (input, ctx) => {
    const stream = await ctx.openStream({ kind: 'provider.reply' });
    runningReplies.set(stream.streamId, speakReply(stream, replyFor(input.messages)));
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
  id: 'anvil.provider',
  version: '1.0.0',
  api: '^1',
  capabilities: [providerStartReply, providerAwaitReply, providerStop],
});
