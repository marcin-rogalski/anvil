import { defineCapability, defineExtension, z } from '@anvil/sdk';

// The sessions extension owns the session facts: it folds the log into the list and the
// history, and records every turn of a conversation. The entry shapes repeat the chat port
// in src of the other extensions; the flows' edge check fails the install when they drift.

const activityStepSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('thinking'), seconds: z.number().min(0), summary: z.string() }),
  z.object({ kind: z.literal('call'), capability: z.string().min(1), meta: z.string() }),
]);

const finishedReplySchema = z.object({
  state: z.enum(['done', 'stopped', 'failed']),
  text: z.string(),
  finishedAt: z.iso.datetime(),
  reason: z.string().min(1).optional(),
});

const conversationEntrySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('exchange'),
    id: z.string().min(1),
    prompt: z.string(),
    promptedAt: z.iso.datetime(),
    workedSeconds: z.number().min(0).optional(),
    activity: z.array(activityStepSchema),
    reply: finishedReplySchema.optional(),
    traceId: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal('compacted'),
    id: z.string().min(1),
    replaced: z.number().int().min(1),
    summary: z.string(),
  }),
]);

const chatSessionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(['idle', 'working', 'needsInput']),
  isUnread: z.boolean(),
  isPinned: z.boolean(),
  updatedAt: z.iso.datetime(),
});

const queuedPromptSchema = z.object({ id: z.string().min(1), text: z.string() });

const SESSION_TYPES = ['session.*', 'context.*'];

function titleFromText(text) {
  const firstLine = text.split('\n')[0].trim();
  return firstLine.length <= 60 ? firstLine : `${firstLine.slice(0, 59)}…`;
}

function sessionIdOf(fact) {
  return fact.payload?.sessionId;
}

// The session id a fact carries, or the trigger's when the flow document names no id: a
// flow's first node has no inbound edge, so the run's trigger fact is the only source.
function resolveSessionId(input, ctx) {
  const fromInput = input?.sessionId;
  if (typeof fromInput === 'string' && fromInput !== '') return fromInput;
  const fromTrigger = ctx.triggerFact?.payload?.sessionId;
  if (typeof fromTrigger === 'string' && fromTrigger !== '') return fromTrigger;
  throw new Error('no session id: the input names none and the trigger fact carries none');
}

function exchangeOf(fact) {
  const payload = fact.payload;
  switch (fact.type) {
    case 'session.prompt.submitted':
      return {
        kind: 'exchange',
        id: payload.exchangeId,
        prompt: payload.text,
        promptedAt: fact.time,
        activity: [],
        traceId: fact.traceId,
      };
    case 'session.reply.completed':
      return { reply: { state: 'done', text: payload.text, finishedAt: fact.time } };
    case 'session.reply.failed':
      return {
        reply: {
          state: 'failed',
          text: payload.partialText ?? '',
          finishedAt: fact.time,
          reason: payload.reason,
        },
      };
    case 'session.reply.stopped':
      return {
        reply: { state: 'stopped', text: payload.partialText ?? '', finishedAt: fact.time },
      };
    default:
      return undefined;
  }
}

function withWorkedSeconds(exchange) {
  if (exchange.reply === undefined) return exchange;
  const worked = (Date.parse(exchange.reply.finishedAt) - Date.parse(exchange.promptedAt)) / 1000;
  return { ...exchange, workedSeconds: Math.max(0, Math.round(worked)) };
}

// One session's entries: its own facts, and for a fork the parent's facts up to the fork.
function foldEntries(facts, sessionId) {
  const fork = facts.find(
    (fact) => fact.type === 'session.forked' && fact.payload?.newSessionId === sessionId,
  );
  const source = [];
  if (fork !== undefined) {
    const forkIndex = facts.findIndex((fact) => fact.id === fork.payload.forkAtFactId);
    source.push(
      ...facts
        .filter((fact) => sessionIdOf(fact) === fork.payload.parentSessionId)
        .filter((fact) => forkIndex === -1 || fact.seq < facts[forkIndex].seq),
    );
  }
  source.push(...facts.filter((fact) => sessionIdOf(fact) === sessionId));
  const entries = [];
  let current;
  for (const fact of source) {
    if (fact.type === 'context.compacted') {
      if (current !== undefined) {
        entries.push(withWorkedSeconds(current));
        current = undefined;
      }
      entries.push({
        kind: 'compacted',
        id: `c-${fact.seq}`,
        replaced: fact.payload.replaced ?? 0,
        summary: fact.payload.summary ?? '',
      });
      continue;
    }
    if (current !== undefined && fact.type === 'session.prompt.submitted') {
      entries.push(withWorkedSeconds(current));
      current = undefined;
    }
    const change = exchangeOf(fact);
    if (change === undefined) continue;
    if (change.reply !== undefined) {
      current = { ...current, ...change };
      entries.push(withWorkedSeconds(current));
      current = undefined;
    } else {
      current = change;
    }
  }
  if (current !== undefined) entries.push(current);
  return entries;
}

function foldSessions(facts) {
  const sessions = new Map();
  for (const fact of facts) {
    const payload = fact.payload;
    switch (fact.type) {
      case 'session.started':
        sessions.set(payload.sessionId, {
          id: payload.sessionId,
          title: payload.title ?? 'Untitled',
          status: 'idle',
          isUnread: false,
          isPinned: false,
          updatedAt: fact.time,
        });
        break;
      case 'session.renamed': {
        const session = sessions.get(payload.sessionId);
        if (session !== undefined) {
          session.title = payload.title;
          session.updatedAt = fact.time;
        }
        break;
      }
      case 'session.pinned': {
        const session = sessions.get(payload.sessionId);
        if (session !== undefined) {
          session.isPinned = true;
          session.updatedAt = fact.time;
        }
        break;
      }
      case 'session.unpinned': {
        const session = sessions.get(payload.sessionId);
        if (session !== undefined) {
          session.isPinned = false;
          session.updatedAt = fact.time;
        }
        break;
      }
      case 'session.archived':
        sessions.delete(payload.sessionId);
        break;
      case 'session.prompt.submitted': {
        const session = sessions.get(payload.sessionId);
        if (session !== undefined) {
          session.status = 'working';
          session.updatedAt = fact.time;
          if (session.title === 'Untitled') session.title = titleFromText(payload.text);
        }
        break;
      }
      case 'session.reply.completed':
      case 'session.reply.failed':
      case 'session.reply.stopped': {
        const session = sessions.get(payload.sessionId);
        if (session !== undefined) {
          session.status = 'idle';
          session.updatedAt = fact.time;
        }
        break;
      }
    }
  }
  const sessions_ = [...sessions.values()];
  // Pinned first, then the most recently touched: the order the session list shows.
  sessions_.sort((a, b) =>
    a.isPinned === b.isPinned ? b.updatedAt.localeCompare(a.updatedAt) : a.isPinned ? -1 : 1,
  );
  return sessions_;
}

const sessionsStart = defineCapability({
  id: 'sessions.start',
  description: 'Opens a session and records its first prompt, returning the ids of the turn.',
  input: z.object({}),
  output: z.object({ sessionId: z.string().min(1), exchangeId: z.string().min(1) }),
  run: async (_input, ctx) => {
    const payload = ctx.triggerFact?.payload ?? {};
    const text = typeof payload.text === 'string' ? payload.text : '';
    const existing = typeof payload.sessionId === 'string' ? payload.sessionId : undefined;
    const sessionId = existing ?? `s-${crypto.randomUUID()}`;
    if (existing === undefined) {
      await ctx.emit({
        type: 'session.started',
        payload: { sessionId, title: titleFromText(text) },
      });
    }
    const exchangeId = `e-${crypto.randomUUID()}`;
    await ctx.emit({
      type: 'session.prompt.submitted',
      payload: { sessionId, exchangeId, text },
    });
    return { sessionId, exchangeId };
  },
});

const sessionsList = defineCapability({
  id: 'sessions.list',
  description: 'Lists the sessions, folded from the facts.',
  input: z.object({}),
  output: z.object({ sessions: z.array(chatSessionSchema) }),
  run: async (_input, ctx) => {
    const facts = await ctx.listFacts({ types: ['session.*'], order: 'asc' });
    return { sessions: foldSessions(facts) };
  },
});

const sessionsGetHistory = defineCapability({
  id: 'sessions.getHistory',
  description: 'Returns the history of one session, folded from the facts.',
  input: z.object({ sessionId: z.string().min(1).optional() }),
  output: z.object({
    sessionId: z.string().min(1),
    entries: z.array(conversationEntrySchema),
    queuedPrompts: z.array(queuedPromptSchema),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const facts = await ctx.listFacts({ types: SESSION_TYPES, order: 'asc' });
    return { sessionId, entries: foldEntries(facts, sessionId), queuedPrompts: [] };
  },
});

const sessionsRename = defineCapability({
  id: 'sessions.rename',
  description: 'Gives a session a new title.',
  input: z.object({ sessionId: z.string().min(1), title: z.string().min(1) }),
  output: z.object({}),
  run: async (input, ctx) => {
    await ctx.emit({
      type: 'session.renamed',
      payload: { sessionId: input.sessionId, title: input.title },
    });
    return {};
  },
});

const sessionsArchive = defineCapability({
  id: 'sessions.archive',
  description: 'Takes a session out of the list.',
  input: z.object({ sessionId: z.string().min(1) }),
  output: z.object({}),
  run: async (input, ctx) => {
    await ctx.emit({ type: 'session.archived', payload: { sessionId: input.sessionId } });
    return {};
  },
});

const sessionsFork = defineCapability({
  id: 'sessions.fork',
  description: 'Forks a session at a fact, carrying the history up to it.',
  input: z.object({
    sessionId: z.string().min(1),
    forkAtFactId: z.string().min(1).optional(),
    newTitle: z.string().min(1).optional(),
  }),
  output: z.object({ newSessionId: z.string().min(1) }),
  run: async (input, ctx) => {
    const newSessionId = `s-${crypto.randomUUID()}`;
    await ctx.emit({
      type: 'session.forked',
      payload: {
        parentSessionId: input.sessionId,
        forkAtFactId: input.forkAtFactId ?? null,
        newSessionId,
        newTitle: input.newTitle ?? null,
      },
    });
    return { newSessionId };
  },
});

const sessionsPin = defineCapability({
  id: 'sessions.pin',
  description: 'Pins a session to the top of the list.',
  input: z.object({ sessionId: z.string().min(1).optional() }),
  output: z.object({}),
  run: async (input, ctx) => {
    await ctx.emit({
      type: 'session.pinned',
      payload: { sessionId: resolveSessionId(input, ctx) },
    });
    return {};
  },
});

const sessionsUnpin = defineCapability({
  id: 'sessions.unpin',
  description: 'Releases a session from the top of the list.',
  input: z.object({ sessionId: z.string().min(1).optional() }),
  output: z.object({}),
  run: async (input, ctx) => {
    await ctx.emit({
      type: 'session.unpinned',
      payload: { sessionId: resolveSessionId(input, ctx) },
    });
    return {};
  },
});

const sessionsRecordReplyOutcome = defineCapability({
  id: 'sessions.recordReplyOutcome',
  description: 'Records how a reply ended: done, stopped with its partial text, or failed.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    exchangeId: z.string().min(1).optional(),
    state: z.enum(['completed', 'stopped', 'failed']),
    text: z.string().optional(),
    reason: z.string().min(1).optional(),
  }),
  output: z.object({ sessionId: z.string().min(1) }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const exchangeId = input.exchangeId ?? ctx.triggerFact?.payload?.exchangeId ?? undefined;
    if (exchangeId === undefined) {
      throw new Error('no exchange id: the input names none and the trigger fact carries none');
    }
    const factType =
      input.state === 'completed'
        ? 'session.reply.completed'
        : input.state === 'stopped'
          ? 'session.reply.stopped'
          : 'session.reply.failed';
    const payload =
      input.state === 'completed'
        ? { sessionId, exchangeId, text: input.text ?? '' }
        : { sessionId, exchangeId, partialText: input.text ?? '', reason: input.reason };
    await ctx.emit({ type: factType, payload });
    return { sessionId };
  },
});

export default defineExtension({
  id: 'anvil.sessions',
  version: '1.0.0',
  api: '^1',
  capabilities: [
    sessionsStart,
    sessionsList,
    sessionsGetHistory,
    sessionsRename,
    sessionsArchive,
    sessionsFork,
    sessionsPin,
    sessionsUnpin,
    sessionsRecordReplyOutcome,
  ],
});
