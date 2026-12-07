import { defineCapability, defineExtension, z } from '@anvil/sdk';

// context.build stringifies the session into its prompt, so it carries the raw thread.
const sessionSchema = z.object({
  threadId: z.string().optional(),
  traceId: z.string(),
  facts: z.array(z.object({ type: z.string(), time: z.string(), payload: z.unknown() })),
});

const promptSchema = z.object({ threadId: z.string().optional() });

// The run's trace is fresh, so the trigger fact is the only carrier of the thread.
const threadIdOf = (ctx) => {
  const parsed = promptSchema.safeParse(ctx.triggerFact?.payload);
  return parsed.success ? parsed.data.threadId : undefined;
};

const sessionInfo = defineCapability({
  id: 'session.info',
  description: 'Gathers the conversation session for the turn.',
  input: z.object({}),
  output: sessionSchema,
  run: async (_input, ctx) => {
    const threadId = threadIdOf(ctx);
    const recent = await ctx.listFacts({ order: 'desc' });
    const thread =
      threadId === undefined
        ? []
        : recent.filter((fact) => fact.payload?.threadId === threadId).reverse();
    const session = {
      threadId,
      traceId: ctx.traceId,
      facts: thread.map((fact) => ({ type: fact.type, time: fact.time, payload: fact.payload })),
    };
    ctx.provide('session', () => session);
    return session;
  },
});

const replyComplete = defineCapability({
  id: 'reply.complete',
  description: 'Records the reply a turn completed with.',
  input: z.object({
    streamId: z.string(),
    text: z.string(),
    modelRef: z.string(),
  }),
  output: z.object({ completed: z.boolean() }),
  run: async (input, ctx) => {
    const result = await ctx.emit({
      type: 'reply.completed',
      payload: {
        threadId: threadIdOf(ctx),
        streamId: input.streamId,
        modelRef: input.modelRef,
        text: input.text,
      },
    });
    if (result.status !== 'recorded') {
      throw new Error(`reply.completed was not recorded: ${result.reason}`);
    }
    return { completed: true };
  },
});

export default defineExtension({
  id: 'anvil.assistant',
  version: '1.0.0',
  api: '^1',
  capabilities: [sessionInfo, replyComplete],
});
