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
  thinking: z.string().optional(),
  finishedAt: z.iso.datetime(),
  reason: z.string().min(1).optional(),
});

const toolCallSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  arguments: z.record(z.string(), z.unknown()),
});

const toolResultSchema = z.object({
  callId: z.string().min(1),
  state: z.enum(['completed', 'failed']),
  text: z.string().optional(),
  reason: z.string().min(1).optional(),
});

const toolHopSchema = z.object({
  text: z.string(),
  calls: z.array(toolCallSchema),
  results: z.array(toolResultSchema),
});

const routeSchema = z.object({
  name: z.string().min(1),
  serverId: z.string().min(1),
  tool: z.string().min(1),
});

// A hop is one model call that ended with tool calls: the words spoken, the calls and the
// results that landed under them. The thread deepens hop by hop (ADR-0020).
const conversationEntrySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('exchange'),
    id: z.string().min(1),
    prompt: z.string(),
    promptedAt: z.iso.datetime(),
    workedSeconds: z.number().min(0).optional(),
    activity: z.array(activityStepSchema),
    hops: z.array(toolHopSchema).optional(),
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

// sessions.search reads both sets in one search, so the BM25 ranks stay comparable;
// a title match's rank is halved, scoring it above a content match of the same rank.
const TITLE_FACT_TYPES = ['session.started', 'session.renamed', 'session.forked'];
const CONTENT_FACT_TYPES = ['session.prompt.submitted', 'session.reply.completed'];
const TITLE_RANK_WEIGHT = 0.5;

// The log caps one read at 100 facts and ascending keeps the oldest, so a fold that needs
// the newest facts — a result just appended — pages on the seq cursor instead.
const FACT_PAGE = 500;

async function listAllFacts(ctx, types) {
  const all = [];
  let after;
  for (;;) {
    const page = await ctx.listFacts(
      after === undefined
        ? { types, order: 'asc', limit: FACT_PAGE }
        : { types, order: 'asc', limit: FACT_PAGE, after },
    );
    if (page.length === 0) break;
    all.push(...page);
    if (page.length < FACT_PAGE) break;
    after = page[page.length - 1].seq;
  }
  return all;
}

function titleFromText(text) {
  const firstLine = text.split('\n')[0].trim();
  if (firstLine === '') return 'Untitled';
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

function replyOf(fact) {
  const payload = fact.payload;
  switch (fact.type) {
    case 'session.reply.completed':
      return {
        state: 'done',
        text: payload.text,
        ...(payload.thinking === undefined ? {} : { thinking: payload.thinking }),
        finishedAt: fact.time,
      };
    case 'session.reply.failed':
      return {
        state: 'failed',
        text: payload.partialText ?? '',
        finishedAt: fact.time,
        reason: payload.reason,
      };
    case 'session.reply.stopped':
      return { state: 'stopped', text: payload.partialText ?? '', finishedAt: fact.time };
    default:
      return undefined;
  }
}

// The model a session runs on: the last selection the log carries, whether it came from a
// prompt or from the picker.
function foldModel(facts, sessionId) {
  let model;
  let contextTokens;
  for (const fact of listSourceFacts(facts, sessionId)) {
    if (fact.type === 'session.modelSelected') {
      model = fact.payload.model;
      contextTokens = fact.payload.contextTokens;
    } else if (fact.type === 'session.prompt.submitted' && typeof fact.payload.model === 'string') {
      model = fact.payload.model;
      contextTokens = fact.payload.contextTokens;
    }
  }
  return { model, contextTokens };
}

// The queue is the session's own live state: a fork starts with an empty one, so the fold
// reads the session's own facts and not the inherited ones.
function listQueuedPrompts(facts, sessionId) {
  const queued = [];
  for (const fact of facts) {
    if (sessionIdOf(fact) !== sessionId) continue;
    if (fact.type === 'session.prompt.queued') {
      queued.push({
        id: fact.payload.queuedPromptId,
        text: fact.payload.text,
        model: fact.payload.model,
        contextTokens: fact.payload.contextTokens,
      });
    } else if (fact.type === 'session.prompt.unqueued') {
      const at = queued.findIndex((item) => item.id === fact.payload.queuedPromptId);
      if (at !== -1) queued.splice(at, 1);
    }
  }
  return queued;
}

// The exchanges the log recorded a prompt for but no reply yet, per session: a session is
// working while its set is not empty.
function openExchangesBySession(facts) {
  const openBySession = new Map();
  for (const fact of facts) {
    const sessionId = sessionIdOf(fact);
    if (typeof sessionId !== 'string') continue;
    let openById = openBySession.get(sessionId);
    if (openById === undefined) {
      openById = new Map();
      openBySession.set(sessionId, openById);
    }
    if (fact.type === 'session.prompt.submitted') {
      openById.set(fact.payload.exchangeId, fact);
    } else if (
      fact.type === 'session.reply.completed' ||
      fact.type === 'session.reply.failed' ||
      fact.type === 'session.reply.stopped'
    ) {
      openById.delete(fact.payload.exchangeId);
    }
  }
  return openBySession;
}

// A trigger payload the log would reject downstream: the run keeps going without it.
function modelOf(payload) {
  return typeof payload.model === 'string' && payload.model !== '' ? payload.model : undefined;
}

function isValidWindow(value) {
  return Number.isInteger(value) && value > 0;
}

function contextTokensOf(payload) {
  return isValidWindow(payload.contextTokens) ? payload.contextTokens : undefined;
}

function calculateWorkedSeconds(promptedAt, finishedAt) {
  const worked = (Date.parse(finishedAt) - Date.parse(promptedAt)) / 1000;
  return Math.max(0, Math.round(worked));
}

// A session's own facts and, for a fork, its parent's up to the fork point. An exchange the
// fork carries keeps its reply even when the reply lands after the fork.
function listSourceFacts(facts, sessionId) {
  const own = facts.filter((fact) => sessionIdOf(fact) === sessionId);
  const fork = facts.find(
    (fact) => fact.type === 'session.forked' && fact.payload?.newSessionId === sessionId,
  );
  if (fork === undefined) return own;
  const cutSeq = facts.find((fact) => fact.id === fork.payload.forkAtFactId)?.seq ?? fork.seq;
  const inherited = listSourceFacts(facts, fork.payload.parentSessionId);
  const carriedExchangeIds = new Set(
    inherited
      .filter((fact) => fact.seq <= cutSeq && fact.type === 'session.prompt.submitted')
      .map((fact) => fact.payload.exchangeId),
  );
  return [
    ...inherited.filter(
      (fact) => fact.seq <= cutSeq || carriedExchangeIds.has(fact.payload?.exchangeId),
    ),
    ...own,
  ];
}

function foldEntries(facts, sessionId) {
  const entries = [];
  const exchangesById = new Map();
  for (const fact of listSourceFacts(facts, sessionId)) {
    if (fact.type === 'context.compacted') {
      const compacted = {
        kind: 'compacted',
        id: `c-${fact.seq}`,
        replaced: fact.payload.replaced ?? 0,
        summary: fact.payload.summary ?? '',
      };
      // An auto-compaction lands after the exchange it keeps: the summary covers the turns
      // before it, so the marker goes before the kept exchange, not where the fact landed.
      const keptAt = entries.findIndex(
        (entry) => entry.id === fact.payload.keptExchangeId && entry.kind === 'exchange',
      );
      if (keptAt === -1) entries.push(compacted);
      else entries.splice(keptAt, 0, compacted);
      continue;
    }
    if (fact.type === 'session.prompt.submitted') {
      const exchange = {
        kind: 'exchange',
        id: fact.payload.exchangeId,
        prompt: fact.payload.text,
        promptedAt: fact.time,
        activity: [],
        traceId: fact.traceId,
      };
      exchangesById.set(exchange.id, exchange);
      entries.push(exchange);
      continue;
    }
    if (fact.type === 'session.toolCalls') {
      const exchange = exchangesById.get(fact.payload?.exchangeId);
      if (exchange === undefined) continue;
      exchange.hops = [
        ...(exchange.hops ?? []),
        {
          text: typeof fact.payload.text === 'string' ? fact.payload.text : '',
          calls: fact.payload.calls ?? [],
          results: [],
        },
      ];
      continue;
    }
    if (fact.type === 'session.toolResults') {
      const exchange = exchangesById.get(fact.payload?.exchangeId);
      const last = exchange?.hops?.at(-1);
      if (last === undefined) continue;
      for (const result of fact.payload.results ?? []) {
        const at = last.results.findIndex((one) => one.callId === result.callId);
        if (at === -1) last.results.push(result);
        else last.results[at] = result;
      }
      continue;
    }
    const reply = replyOf(fact);
    const exchange = exchangesById.get(fact.payload?.exchangeId);
    if (reply === undefined || exchange === undefined || exchange.reply !== undefined) continue;
    exchange.reply = reply;
    exchange.workedSeconds = calculateWorkedSeconds(exchange.promptedAt, reply.finishedAt);
  }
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
      case 'session.forked': {
        const parent = sessions.get(payload.parentSessionId);
        sessions.set(payload.newSessionId, {
          id: payload.newSessionId,
          title: payload.newTitle ?? parent?.title ?? 'Untitled',
          status: 'idle',
          isUnread: false,
          isPinned: false,
          updatedAt: fact.time,
        });
        break;
      }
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
        }
        break;
      }
      case 'session.unpinned': {
        const session = sessions.get(payload.sessionId);
        if (session !== undefined) {
          session.isPinned = false;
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
    const model = modelOf(payload);
    const contextTokens = contextTokensOf(payload);
    await ctx.emit({
      type: 'session.prompt.submitted',
      payload: {
        sessionId,
        exchangeId,
        text,
        ...(model === undefined ? {} : { model, contextTokens }),
      },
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
    const facts = await listAllFacts(ctx, ['session.*']);
    return { sessions: foldSessions(facts) };
  },
});

const sessionsSearch = defineCapability({
  id: 'sessions.search',
  description:
    'Finds sessions by the log full-text search: a title match scores above a content match.',
  input: z.object({
    query: z.string().min(1),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  output: z.object({ results: z.array(chatSessionSchema.extend({ snippet: z.string() })) }),
  run: async (input, ctx) => {
    const hits = await ctx.searchFacts({
      query: input.query,
      types: [...TITLE_FACT_TYPES, ...CONTENT_FACT_TYPES],
      limit: 100,
    });
    const bestBySession = new Map();
    for (const hit of hits) {
      const payload = hit.fact.payload ?? {};
      const sessionId = payload.sessionId ?? payload.newSessionId;
      if (typeof sessionId !== 'string') continue;
      const weight = TITLE_FACT_TYPES.includes(hit.fact.type) ? TITLE_RANK_WEIGHT : 1;
      const score = hit.rank * weight;
      const best = bestBySession.get(sessionId);
      if (best === undefined || score < best.score) {
        bestBySession.set(sessionId, { score, snippet: hit.snippet });
      }
    }
    // The fold decides what a session is now: an archived one drops out and a renamed one
    // answers under its new title, whatever fact the hit landed on.
    const sessions = new Map(
      foldSessions(await listAllFacts(ctx, ['session.*'])).map((one) => [one.id, one]),
    );
    const results = [];
    for (const [sessionId, best] of bestBySession) {
      const session = sessions.get(sessionId);
      if (session === undefined) continue;
      results.push({ ...session, snippet: best.snippet, score: best.score });
    }
    results.sort((a, b) => a.score - b.score);
    return {
      results: results.slice(0, input.limit ?? 20).map(({ score, ...session }) => session),
    };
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
    // The exchange a turn is still working on: the loop's flows name their reply and
    // record nodes with it, the trigger fact of a later run carrying no exchange id.
    openExchangeId: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
    contextTokens: z.number().int().positive().optional(),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const facts = await listAllFacts(ctx, SESSION_TYPES);
    const entries = foldEntries(facts, sessionId);
    const open = entries.findLast(
      (entry) => entry.kind === 'exchange' && entry.reply === undefined,
    );
    return {
      sessionId,
      entries,
      queuedPrompts: listQueuedPrompts(facts, sessionId).map(({ id, text }) => ({ id, text })),
      ...(open === undefined ? {} : { openExchangeId: open.id }),
      ...foldModel(facts, sessionId),
    };
  },
});

const sessionsEnqueue = defineCapability({
  id: 'sessions.enqueue',
  description: 'Records a prompt waiting for the session, for the queue the composer shows.',
  input: z.object({}),
  output: z.object({ sessionId: z.string().min(1), queuedPromptId: z.string().min(1) }),
  run: async (_input, ctx) => {
    const sessionId = resolveSessionId({}, ctx);
    const payload = ctx.triggerFact?.payload ?? {};
    const text = payload.text;
    if (typeof text !== 'string' || text === '') {
      throw new Error('no prompt: the trigger fact carries none');
    }
    const model = modelOf(payload);
    const contextTokens = contextTokensOf(payload);
    const queuedPromptId = `q-${crypto.randomUUID()}`;
    await ctx.emit({
      type: 'session.prompt.queued',
      payload: {
        sessionId,
        queuedPromptId,
        text,
        ...(model === undefined ? {} : { model, contextTokens }),
      },
    });
    return { sessionId, queuedPromptId };
  },
});

const sessionsUnqueue = defineCapability({
  id: 'sessions.unqueue',
  description: 'Removes a prompt from the session queue.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    queuedPromptId: z.string().min(1).optional(),
  }),
  output: z.object({ sessionId: z.string().min(1), queuedPromptId: z.string().min(1) }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const queuedPromptId = input.queuedPromptId ?? ctx.triggerFact?.payload?.queuedPromptId;
    if (typeof queuedPromptId !== 'string' || queuedPromptId === '') {
      throw new Error(
        'no queued prompt id: the input names none and the trigger fact carries none',
      );
    }
    await ctx.emit({
      type: 'session.prompt.unqueued',
      payload: { sessionId, queuedPromptId },
    });
    return { sessionId, queuedPromptId };
  },
});

const sessionsDequeue = defineCapability({
  id: 'sessions.dequeue',
  description:
    'Pops the head of the session queue and records it leaving, answering the prompt it held.',
  input: z.object({ sessionId: z.string().min(1).optional() }),
  output: z.object({
    sessionId: z.string().min(1),
    queuedPromptId: z.string().min(1).optional(),
    text: z.string().optional(),
    model: z.string().min(1).optional(),
    contextTokens: z.number().int().positive().optional(),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const facts = await listAllFacts(ctx, ['session.*']);
    // A session with an exchange still open is mid-turn: the queue waits for it to end, so
    // a prompt queued into an idle session runs at once and a queued one never races the turn.
    if ((openExchangesBySession(facts).get(sessionId)?.size ?? 0) > 0) return { sessionId };
    const [head] = listQueuedPrompts(facts, sessionId);
    if (head === undefined) return { sessionId };
    await ctx.emit({
      type: 'session.prompt.unqueued',
      payload: { sessionId, queuedPromptId: head.id },
    });
    const { id, text, model, contextTokens } = head;
    return {
      sessionId,
      queuedPromptId: id,
      text,
      ...(model === undefined ? {} : { model }),
      ...(contextTokens === undefined ? {} : { contextTokens }),
    };
  },
});

const sessionsSelectModel = defineCapability({
  id: 'sessions.selectModel',
  description: 'Records the model a session runs on, with its context size.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
    contextTokens: z.number().int().positive().optional(),
  }),
  output: z.object({ sessionId: z.string().min(1) }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const model = input.model ?? ctx.triggerFact?.payload?.model;
    const contextTokens = input.contextTokens ?? ctx.triggerFact?.payload?.contextTokens;
    if (typeof model !== 'string' || model === '' || !isValidWindow(contextTokens)) {
      throw new Error('no model: the input names none and the trigger fact carries none');
    }
    await ctx.emit({
      type: 'session.modelSelected',
      payload: { sessionId, model, contextTokens },
    });
    return { sessionId };
  },
});

const sessionsRename = defineCapability({
  id: 'sessions.rename',
  description: 'Gives a session a new title.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    title: z.string().min(1).optional(),
  }),
  output: z.object({}),
  run: async (input, ctx) => {
    const title = input.title ?? ctx.triggerFact?.payload?.title;
    if (typeof title !== 'string' || title === '') {
      throw new Error('no title: the input names none and the trigger fact carries none');
    }
    await ctx.emit({
      type: 'session.renamed',
      payload: { sessionId: resolveSessionId(input, ctx), title },
    });
    return {};
  },
});

const sessionsArchive = defineCapability({
  id: 'sessions.archive',
  description: 'Takes a session out of the list.',
  input: z.object({ sessionId: z.string().min(1).optional() }),
  output: z.object({}),
  run: async (input, ctx) => {
    await ctx.emit({
      type: 'session.archived',
      payload: { sessionId: resolveSessionId(input, ctx) },
    });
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

// A run dies with its process, so an exchange the log left without a reply ended
// interrupted; the failure fact is what takes the session back out of "working".
const sessionsRecordInterruptedTurns = defineCapability({
  id: 'sessions.recordInterruptedTurns',
  description:
    'Records a failed reply for every exchange the log left without one, and answers how many.',
  input: z.object({}),
  output: z.object({ interrupted: z.number().int().min(0) }),
  run: async (_input, ctx) => {
    const facts = await listAllFacts(ctx, ['session.*']);
    const openById = new Map();
    for (const sessionExchanges of openExchangesBySession(facts).values()) {
      for (const [exchangeId, prompt] of sessionExchanges) openById.set(exchangeId, prompt);
    }
    for (const prompt of openById.values()) {
      await ctx.emit({
        type: 'session.reply.failed',
        payload: {
          sessionId: prompt.payload.sessionId,
          exchangeId: prompt.payload.exchangeId,
          partialText: '',
          reason: 'interrupted by quitting',
        },
      });
    }
    return { interrupted: openById.size };
  },
});

const sessionsRecordReplyOutcome = defineCapability({
  id: 'sessions.recordReplyOutcome',
  description:
    'Records how a reply ended: done, stopped with its partial text, failed, or ended with tool calls.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    exchangeId: z.string().min(1).optional(),
    state: z.enum(['completed', 'stopped', 'failed', 'toolCalls']),
    text: z.string().optional(),
    thinking: z.string().optional(),
    reason: z.string().min(1).optional(),
    calls: z.array(toolCallSchema).optional(),
    routes: z.array(routeSchema).optional(),
  }),
  output: z.object({ sessionId: z.string().min(1) }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const exchangeId = input.exchangeId ?? ctx.triggerFact?.payload?.exchangeId ?? undefined;
    if (exchangeId === undefined) {
      throw new Error('no exchange id: the input names none and the trigger fact carries none');
    }
    if (input.state === 'toolCalls') {
      if (input.calls === undefined || input.calls.length === 0) {
        throw new Error('no calls: a reply that ended with tool calls carries none');
      }
      await ctx.emit({
        type: 'session.toolCalls',
        payload: {
          sessionId,
          exchangeId,
          text: input.text ?? '',
          calls: input.calls,
          routes: input.routes ?? [],
        },
      });
      return { sessionId };
    }
    const factType =
      input.state === 'completed'
        ? 'session.reply.completed'
        : input.state === 'stopped'
          ? 'session.reply.stopped'
          : 'session.reply.failed';
    const payload =
      input.state === 'completed'
        ? {
            sessionId,
            exchangeId,
            text: input.text ?? '',
            ...(input.thinking === undefined || input.thinking === ''
              ? {}
              : { thinking: input.thinking }),
          }
        : { sessionId, exchangeId, partialText: input.text ?? '', reason: input.reason };
    await ctx.emit({ type: factType, payload });
    return { sessionId };
  },
});

const sessionsAppendToolResults = defineCapability({
  id: 'sessions.appendToolResults',
  description:
    'Stores the results of tool calls under their exchange, and records the round complete when every call has one.',
  input: z.object({
    sessionId: z.string().min(1).optional(),
    exchangeId: z.string().min(1).optional(),
    results: z.array(
      z.object({
        callId: z.string().min(1),
        state: z.enum(['completed', 'pending', 'failed']),
        text: z.string().optional(),
        reason: z.string().min(1).optional(),
      }),
    ),
  }),
  output: z.object({
    sessionId: z.string().min(1),
    exchangeId: z.string().min(1),
    complete: z.boolean(),
  }),
  run: async (input, ctx) => {
    const sessionId = resolveSessionId(input, ctx);
    const exchangeId = input.exchangeId ?? ctx.triggerFact?.payload?.exchangeId;
    if (typeof exchangeId !== 'string' || exchangeId === '') {
      throw new Error('no exchange id: the input names none and the trigger fact carries none');
    }
    // A pending call waits on a human: it lands nowhere until the decision resumes it.
    const landed = input.results.filter((result) => result.state !== 'pending');
    if (landed.length > 0) {
      await ctx.emit({
        type: 'session.toolResults',
        payload: {
          sessionId,
          exchangeId,
          results: landed.map(({ callId, state, text, reason }) => ({
            callId,
            state,
            ...(text === undefined ? {} : { text }),
            ...(reason === undefined ? {} : { reason }),
          })),
        },
      });
    }
    const facts = await listAllFacts(ctx, ['session.*']);
    const exchange = foldEntries(facts, sessionId).find(
      (entry) => entry.kind === 'exchange' && entry.id === exchangeId,
    );
    const hops = exchange?.kind === 'exchange' ? (exchange.hops ?? []) : [];
    const complete =
      hops.length > 0 &&
      hops.every((hop) =>
        hop.calls.every((call) => hop.results.some((result) => result.callId === call.id)),
      );
    if (complete) {
      await ctx.emit({
        type: 'session.toolRoundComplete',
        payload: { sessionId, exchangeId },
      });
    }
    return { sessionId, exchangeId, complete };
  },
});

export default defineExtension({
  id: 'anvil.sessions',
  version: '1.0.0',
  api: '^1',
  capabilities: [
    sessionsStart,
    sessionsList,
    sessionsSearch,
    sessionsGetHistory,
    sessionsEnqueue,
    sessionsUnqueue,
    sessionsDequeue,
    sessionsSelectModel,
    sessionsRename,
    sessionsArchive,
    sessionsFork,
    sessionsPin,
    sessionsUnpin,
    sessionsRecordReplyOutcome,
    sessionsRecordInterruptedTurns,
    sessionsAppendToolResults,
  ],
});
