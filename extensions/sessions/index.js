import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The sessions extension owns the session facts. The capabilities fold the facts into
// state directly, since extensions cannot register projections with the core.

function foldSessions(facts) {
  const sessions = new Map();
  for (const fact of facts) {
    const payload = fact.payload;
    switch (fact.type) {
      case 'session.started': {
        sessions.set(payload.sessionId, {
          id: payload.sessionId,
          title: payload.title ?? 'Untitled',
          status: 'idle',
          isUnread: false,
          isPinned: false,
          updatedAt: fact.time,
        });
        break;
      }
      case 'session.renamed': {
        const session = sessions.get(payload.sessionId);
        if (session) {
          session.title = payload.title;
          session.updatedAt = fact.time;
        }
        break;
      }
      case 'session.pinned': {
        const session = sessions.get(payload.sessionId);
        if (session) {
          session.isPinned = true;
          session.updatedAt = fact.time;
        }
        break;
      }
      case 'session.unpinned': {
        const session = sessions.get(payload.sessionId);
        if (session) {
          session.isPinned = false;
          session.updatedAt = fact.time;
        }
        break;
      }
      case 'session.archived': {
        // Archived sessions leave the list; for now, just remove them.
        sessions.delete(payload.sessionId);
        break;
      }
    }
  }
  return [...sessions.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

const sessionsList = defineCapability({
  id: 'sessions.list',
  description: 'Lists the sessions, folded from the facts.',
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
    const facts = await ctx.listFacts({ types: ['session.*'], order: 'asc' });
    const sessions = foldSessions(facts);
    return { sessions };
  },
});

function foldHistory(facts, sessionId) {
  const entries = [];
  let currentExchange = null;
  for (const fact of facts) {
    if (fact.payload?.sessionId !== sessionId) continue;
    const payload = fact.payload;
    switch (fact.type) {
      case 'session.prompt.submitted': {
        if (currentExchange) entries.push(currentExchange);
        currentExchange = {
          kind: 'exchange',
          id: payload.exchangeId ?? `e-${fact.seq}`,
          prompt: payload.text,
          promptedAt: fact.time,
          activity: [],
          traceId: fact.traceId,
        };
        break;
      }
      case 'session.reply.completed': {
        if (currentExchange && currentExchange.id === payload.exchangeId) {
          currentExchange.reply = {
            state: 'done',
            text: payload.text,
            finishedAt: fact.time,
          };
          entries.push(currentExchange);
          currentExchange = null;
        }
        break;
      }
      case 'session.reply.failed': {
        if (currentExchange && currentExchange.id === payload.exchangeId) {
          currentExchange.reply = {
            state: 'failed',
            text: payload.partialText ?? '',
            finishedAt: fact.time,
            reason: payload.reason,
          };
          entries.push(currentExchange);
          currentExchange = null;
        }
        break;
      }
      case 'session.reply.stopped': {
        if (currentExchange && currentExchange.id === payload.exchangeId) {
          currentExchange.reply = {
            state: 'stopped',
            text: payload.partialText ?? '',
            finishedAt: fact.time,
          };
          entries.push(currentExchange);
          currentExchange = null;
        }
        break;
      }
      case 'context.compacted': {
        if (currentExchange) {
          entries.push(currentExchange);
          currentExchange = null;
        }
        entries.push({
          kind: 'compacted',
          id: `c-${fact.seq}`,
          replaced: payload.replaced ?? 0,
          summary: payload.summary ?? '',
        });
        break;
      }
    }
  }
  if (currentExchange) entries.push(currentExchange);
  return entries;
}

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
  run: async (input, ctx) => {
    const facts = await ctx.listFacts({ types: ['session.*', 'context.*'], order: 'asc' });
    const entries = foldHistory(facts, input.sessionId);
    return { entries, queuedPrompts: [] };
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
