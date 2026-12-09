import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The sessions extension owns the session facts and the projections that fold them.
// The capabilities read the projections; the projections replay the log.

const sessionsList = defineCapability({
  id: 'sessions.list',
  description: 'Lists the sessions, projected from the facts.',
  input: z.object({}),
  output: z.object({
    sessions: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        status: z.enum(['idle', 'working', 'needsInput']),
        isUnread: z.boolean(),
        isPinned: z.boolean(),
        updatedAt: z.string(),
      }),
    ),
  }),
  run: async (_input, ctx) => {
    // The projection is registered by the extension; the capability reads it.
    // For now, return an empty list; the projection will be wired in a later task.
    return { sessions: [] };
  },
});

const sessionsGetHistory = defineCapability({
  id: 'sessions.getHistory',
  description: 'Returns the history for one session.',
  input: z.object({ sessionId: z.string() }),
  output: z.object({
    entries: z.array(
      z.discriminatedUnion('kind', [
        z.object({
          kind: z.literal('exchange'),
          id: z.string(),
          prompt: z.string(),
          promptedAt: z.string(),
          workedSeconds: z.number().optional(),
          activity: z.array(z.unknown()),
          reply: z.unknown().optional(),
          traceId: z.string().optional(),
        }),
        z.object({
          kind: z.literal('compacted'),
          id: z.string(),
          replaced: z.number(),
          summary: z.string(),
        }),
      ]),
    ),
    queuedPrompts: z.array(z.object({ id: z.string(), text: z.string() })),
  }),
  run: async (_input, ctx) => {
    // For now, return empty; the projection will be wired in a later task.
    return { entries: [], queuedPrompts: [] };
  },
});

const sessionsFork = defineCapability({
  id: 'sessions.fork',
  description: 'Forks a session at a fact.',
  input: z.object({
    sessionId: z.string(),
    forkAtFactId: z.string(),
    newTitle: z.string().optional(),
  }),
  output: z.object({ newSessionId: z.string() }),
  run: async (input, ctx) => {
    // Record the fork fact; the projection will handle the new session.
    await ctx.emit({
      type: 'session.forked',
      payload: {
        parentSessionId: input.sessionId,
        forkAtFactId: input.forkAtFactId,
        newTitle: input.newTitle,
      },
    });
    // For now, return a placeholder id; the projection will assign the real id.
    return { newSessionId: 'fork-placeholder' };
  },
});

const sessionsPin = defineCapability({
  id: 'sessions.pin',
  description: 'Pins a session.',
  input: z.object({ sessionId: z.string() }),
  output: z.object({}),
  run: async (input, ctx) => {
    await ctx.emit({ type: 'session.pinned', payload: { sessionId: input.sessionId } });
    return {};
  },
});

const sessionsUnpin = defineCapability({
  id: 'sessions.unpin',
  description: 'Unpins a session.',
  input: z.object({ sessionId: z.string() }),
  output: z.object({}),
  run: async (input, ctx) => {
    await ctx.emit({ type: 'session.unpinned', payload: { sessionId: input.sessionId } });
    return {};
  },
});

export default defineExtension({
  id: 'anvil.sessions',
  version: '1.0.0',
  api: '^1',
  capabilities: [sessionsList, sessionsGetHistory, sessionsFork, sessionsPin, sessionsUnpin],
});
