import type { CallContext, FactDto } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

const contextFor = (
  emitted: { type: string; payload: unknown }[],
  options: { facts?: FactDto[]; triggerFact?: FactDto; includeEmitted?: boolean } = {},
): CallContext =>
  ({
    emit: async (fact: { type: string; payload: unknown }) => {
      emitted.push({ type: fact.type, payload: fact.payload });
      return { status: 'recorded' };
    },
    // The log stores before it dispatches, so a capability that re-reads after its own
    // emit sees what it emitted; includeEmitted mirrors that.
    listFacts: async () =>
      options.includeEmitted === true
        ? [
            ...(options.facts ?? []),
            ...emitted.map((one, index) =>
              fact(100 + index, one.type, one.payload as Record<string, unknown>),
            ),
          ]
        : (options.facts ?? []),
    triggerFact: options.triggerFact,
    provide: () => {},
    use: async () => {
      throw new Error('use is never used by this capability');
    },
    set: () => {},
    get: () => undefined,
    feedViews: () => {},
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }) as unknown as CallContext;

const fact = (
  seq: number,
  type: string,
  payload: Record<string, unknown>,
  time = '2026-12-09T10:00:00.000Z',
): FactDto => ({
  id: `f-${seq}`,
  seq,
  time,
  type,
  source: 'system',
  traceId: 't-1',
  payload,
});

// The stand-in's snippet: the first payload string carrying a matched word.
function snippetOf(row: FactDto, words: readonly string[]): string {
  for (const value of Object.values(row.payload ?? {})) {
    if (typeof value !== 'string') continue;
    if (words.some((word) => value.toLowerCase().includes(word))) return value;
  }
  return row.type;
}

// A faithful stand-in for the event log: it honours the query the way SqliteEventLog does —
// type filter, seq cursor, order and the default 100-fact cap — so a test can reproduce the
// truncation the shared stub, which returns every fact whatever the query, cannot.
const logContextFor = (
  emitted: { type: string; payload: unknown }[],
  baseFacts: FactDto[],
): CallContext => {
  const rows = (): FactDto[] => {
    const maxSeq = baseFacts.reduce((max, one) => Math.max(max, one.seq), 0);
    const logged = emitted.map((one, index) =>
      fact(maxSeq + 1 + index, one.type, one.payload as Record<string, unknown>),
    );
    return [...baseFacts, ...logged];
  };
  return {
    emit: async (one: { type: string; payload: unknown }) => {
      emitted.push({ type: one.type, payload: one.payload });
      return { status: 'recorded' };
    },
    listFacts: async (query: {
      types?: readonly string[];
      after?: number;
      limit?: number;
      order?: 'asc' | 'desc';
    }) => {
      const types = query.types;
      let found = rows();
      if (types?.length) {
        found = found.filter((one) =>
          types.some((type) =>
            type.endsWith('*') ? one.type.startsWith(type.slice(0, -1)) : one.type === type,
          ),
        );
      }
      if (query.after !== undefined) found = found.filter((one) => one.seq > query.after);
      found = [...found].sort((a, b) => (query.order === 'desc' ? b.seq - a.seq : a.seq - b.seq));
      return found.slice(0, Math.min(query.limit ?? 100, 1000));
    },
    // A stand-in for the log's search: every word must appear in the fact's type or
    // payload strings, and the rank approximates BM25's term frequency — more occurrences
    // of the first word, lower rank. The ranking itself is the log layer's to test.
    searchFacts: async (query: { query: string; types?: readonly string[]; limit?: number }) => {
      const words = query.query
        .toLowerCase()
        .split(/\s+/)
        .filter((one) => one !== '');
      const hits = [];
      for (const row of rows()) {
        if (query.types?.length && !query.types.includes(row.type)) continue;
        const text = `${row.type} ${JSON.stringify(row.payload ?? {})}`.toLowerCase();
        if (!words.every((word) => text.includes(word))) continue;
        const occurrences = words[0] === undefined ? 0 : text.split(words[0]).length - 1;
        if (occurrences === 0) continue;
        hits.push({ fact: row, snippet: snippetOf(row, words), rank: 1 / occurrences });
      }
      return hits.slice(0, query.limit ?? 20);
    },
    triggerFact: undefined,
    provide: () => {},
    use: async () => {
      throw new Error('use is never used by this capability');
    },
    set: () => {},
    get: () => undefined,
    feedViews: () => {},
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  } as unknown as CallContext;
};

describe('sessions extension', () => {
  it('declares the fact types and capabilities in the manifest', () => {
    expect(manifest.id).toBe('anvil.sessions');
    expect(manifest.contributions.factTypes).toHaveLength(16);
    expect(manifest.contributions.capabilities).toEqual(
      extension.capabilities.map((entry) => entry.descriptor.id),
    );
  });

  it('sessions.start opens a session and records the first prompt', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const ctx = contextFor(emitted, {
      triggerFact: fact(1, 'chat-ui.promptSubmitted', { text: 'Hello there\nand more' }),
    });
    const result = await capabilityOf('sessions.start').run({}, ctx);
    expect(emitted[0]).toMatchObject({ type: 'session.started' });
    expect((emitted[0].payload as { title: string }).title).toBe('Hello there');
    expect(emitted[1]).toMatchObject({ type: 'session.prompt.submitted' });
    expect(result.sessionId).toMatch(/^s-/);
    expect(result.exchangeId).toMatch(/^e-/);
  });

  it('sessions.start reuses the session the trigger names', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const ctx = contextFor(emitted, {
      triggerFact: fact(1, 'chat-ui.promptSubmitted', {
        sessionId: 's-known',
        text: 'Again',
      }),
    });
    const result = await capabilityOf('sessions.start').run({}, ctx);
    expect(emitted).toHaveLength(1);
    expect(emitted[0].type).toBe('session.prompt.submitted');
    expect(result.sessionId).toBe('s-known');
  });

  it('sessions.list folds pins first and a working status', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-1', title: 'One' }),
      fact(2, 'session.started', { sessionId: 's-2', title: 'Two' }),
      fact(3, 'session.pinned', { sessionId: 's-2' }),
      fact(4, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'working',
      }),
    ];
    const result = await capabilityOf('sessions.list').run({}, contextFor([], { facts }));
    expect(result.sessions.map((session) => session.id)).toEqual(['s-2', 's-1']);
    expect(result.sessions[1].status).toBe('working');
  });

  it('sessions.search finds a session by a word in its title', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-1', title: 'Digest for Tuesday' }),
      fact(2, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'meeting notes',
      }),
      fact(3, 'session.reply.completed', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Here is the digest',
      }),
    ];
    const result = await capabilityOf('sessions.search').run(
      { query: 'digest' },
      logContextFor([], facts),
    );
    expect(result.results.map((one) => one.id)).toEqual(['s-1']);
    expect(result.results[0].title).toBe('Digest for Tuesday');
    expect(result.results[0].snippet).toContain('Digest for Tuesday');
  });

  it('sessions.search finds a session by a word in its conversation', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-1', title: 'Digest for Tuesday' }),
      fact(2, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'meeting notes',
      }),
    ];
    const result = await capabilityOf('sessions.search').run(
      { query: 'meeting' },
      logContextFor([], facts),
    );
    expect(result.results.map((one) => one.id)).toEqual(['s-1']);
    expect(result.results[0].snippet).toContain('meeting');
  });

  it('sessions.search scores a title match above a content match', async () => {
    // The content fact is discovered first; only the title's halved rank lifts s-title
    // above it, so removing the boost fails this test.
    const facts = [
      fact(1, 'session.started', { sessionId: 's-content', title: 'Groceries' }),
      fact(2, 'session.prompt.submitted', {
        sessionId: 's-content',
        exchangeId: 'e-1',
        text: 'the digest plan',
      }),
      fact(3, 'session.started', { sessionId: 's-title', title: 'Digest plans' }),
    ];
    const result = await capabilityOf('sessions.search').run(
      { query: 'digest' },
      logContextFor([], facts),
    );
    expect(result.results.map((one) => one.id)).toEqual(['s-title', 's-content']);
  });

  it('sessions.search drops an archived session and answers a renamed one by its new title', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-old', title: 'Old digest' }),
      fact(2, 'session.archived', { sessionId: 's-old' }),
      fact(3, 'session.started', { sessionId: 's-new', title: 'Notes' }),
      fact(4, 'session.renamed', { sessionId: 's-new', title: 'Digest renamed' }),
    ];
    const result = await capabilityOf('sessions.search').run(
      { query: 'digest' },
      logContextFor([], facts),
    );
    expect(result.results.map((one) => one.id)).toEqual(['s-new']);
    expect(result.results[0].title).toBe('Digest renamed');
  });

  it('sessions.search finds a forked session by its new title', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-parent', title: 'Original digest' }),
      fact(2, 'session.forked', {
        parentSessionId: 's-parent',
        newSessionId: 's-fork',
        newTitle: 'Digest fork',
      }),
    ];
    const result = await capabilityOf('sessions.search').run(
      { query: 'fork' },
      logContextFor([], facts),
    );
    expect(result.results.map((one) => one.id)).toEqual(['s-fork']);
    expect(result.results[0].title).toBe('Digest fork');
  });

  it('sessions.search caps the results at the limit', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-1', title: 'Digest one' }),
      fact(2, 'session.started', { sessionId: 's-2', title: 'Digest two' }),
      fact(3, 'session.started', { sessionId: 's-3', title: 'Digest three' }),
    ];
    const result = await capabilityOf('sessions.search').run(
      { query: 'digest', limit: 2 },
      logContextFor([], facts),
    );
    expect(result.results).toHaveLength(2);
  });

  it('sessions.getHistory folds exchanges and compactions', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Hello',
      }),
      fact(
        2,
        'session.reply.completed',
        {
          sessionId: 's-1',
          exchangeId: 'e-1',
          text: 'Hi there',
        },
        '2026-12-09T10:00:05.000Z',
      ),
      fact(3, 'context.compacted', { sessionId: 's-1', replaced: 1, summary: 'One turn' }),
      fact(4, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-2',
        text: 'Again',
      }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(result.entries).toHaveLength(3);
    expect(result.entries[0]).toMatchObject({
      kind: 'exchange',
      id: 'e-1',
      prompt: 'Hello',
      reply: { state: 'done', text: 'Hi there' },
      workedSeconds: 5,
    });
    expect(result.entries[1]).toMatchObject({ kind: 'compacted', replaced: 1 });
    expect(result.entries[2]).toMatchObject({ kind: 'exchange', id: 'e-2' });
    expect((result.entries[2] as { reply?: unknown }).reply).toBeUndefined();
  });

  it('sessions.getHistory folds the thought into the reply that carried it', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-1', text: 'Hello' }),
      fact(2, 'session.reply.completed', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Hi there',
        thinking: 'Greeted warmly',
      }),
      fact(3, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-2', text: 'Again' }),
      fact(4, 'session.reply.completed', { sessionId: 's-1', exchangeId: 'e-2', text: 'Hi again' }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(result.entries[0]).toMatchObject({
      reply: { state: 'done', text: 'Hi there', thinking: 'Greeted warmly' },
    });
    expect((result.entries[1] as { reply?: unknown }).reply).not.toHaveProperty('thinking');
  });

  it('sessions.getHistory reads the session from the trigger when the input names none', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-9',
        exchangeId: 'e-1',
        text: 'Hello',
      }),
    ];
    const ctx = contextFor([], {
      facts,
      triggerFact: fact(2, 'chat-ui.sessionSelected', { sessionId: 's-9' }),
    });
    const result = await capabilityOf('sessions.getHistory').run({}, ctx);
    expect(result.sessionId).toBe('s-9');
    expect(result.entries).toHaveLength(1);
  });

  it('sessions.getHistory carries a fork its parent history up to the fork fact', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Parent prompt',
      }),
      fact(2, 'session.forked', {
        parentSessionId: 's-1',
        forkAtFactId: 'f-2',
        newSessionId: 's-2',
        newTitle: null,
      }),
      fact(3, 'session.prompt.submitted', {
        sessionId: 's-2',
        exchangeId: 'e-2',
        text: 'Fork prompt',
      }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-2' },
      contextFor([], { facts }),
    );
    expect(result.entries.map((entry) => (entry.kind === 'exchange' ? entry.prompt : 'x'))).toEqual(
      ['Parent prompt', 'Fork prompt'],
    );
  });

  it('sessions.getHistory gives each reply to the exchange it answers when prompts overlap', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-1', text: 'First' }),
      fact(2, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-2', text: 'Second' }),
      fact(3, 'session.reply.completed', { sessionId: 's-1', exchangeId: 'e-1', text: 'To first' }),
      fact(4, 'session.reply.completed', {
        sessionId: 's-1',
        exchangeId: 'e-2',
        text: 'To second',
      }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(
      result.entries.map((entry) =>
        entry.kind === 'exchange' ? [entry.prompt, entry.reply?.text] : [],
      ),
    ).toEqual([
      ['First', 'To first'],
      ['Second', 'To second'],
    ]);
  });

  it('sessions.getHistory ignores a reply whose exchange it never saw', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-1', text: 'Hello' }),
      fact(2, 'session.reply.completed', { sessionId: 's-1', exchangeId: 'e-1', text: 'Hi' }),
      fact(3, 'session.reply.stopped', { sessionId: 's-1', exchangeId: 'e-gone', partialText: '' }),
    ];
    const capability = capabilityOf('sessions.getHistory');
    const result = await capability.run({ sessionId: 's-1' }, contextFor([], { facts }));
    expect(capability.descriptor.outputSchema.safeParse(result).success).toBe(true);
    expect(result.entries).toMatchObject([{ id: 'e-1', reply: { state: 'done', text: 'Hi' } }]);
  });

  it('sessions.getHistory cuts a fork without a fork point where the fork was made', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-1', text: 'Before' }),
      fact(2, 'session.forked', {
        parentSessionId: 's-1',
        forkAtFactId: null,
        newSessionId: 's-2',
        newTitle: null,
      }),
      fact(3, 'session.reply.completed', { sessionId: 's-1', exchangeId: 'e-1', text: 'Late' }),
      fact(4, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-2', text: 'After' }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-2' },
      contextFor([], { facts }),
    );
    expect(
      result.entries.map((entry) =>
        entry.kind === 'exchange' ? [entry.prompt, entry.reply?.text] : [],
      ),
    ).toEqual([['Before', 'Late']]);
  });

  it('sessions.list lists a fork under its own title, or else its parent title', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-1', title: 'Parent' }),
      fact(2, 'session.forked', {
        parentSessionId: 's-1',
        forkAtFactId: null,
        newSessionId: 's-2',
        newTitle: null,
      }),
      fact(3, 'session.forked', {
        parentSessionId: 's-1',
        forkAtFactId: null,
        newSessionId: 's-3',
        newTitle: 'Other road',
      }),
    ];
    const result = await capabilityOf('sessions.list').run({}, contextFor([], { facts }));
    expect(result.sessions.map((session) => [session.id, session.title]).sort()).toEqual([
      ['s-1', 'Parent'],
      ['s-2', 'Parent'],
      ['s-3', 'Other road'],
    ]);
  });

  it('sessions.list keeps a session in its place when it is pinned and unpinned', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-1', title: 'Older' }, '2026-12-09T10:00:00.000Z'),
      fact(2, 'session.started', { sessionId: 's-2', title: 'Newer' }, '2026-12-09T11:00:00.000Z'),
      fact(3, 'session.pinned', { sessionId: 's-1' }, '2026-12-09T12:00:00.000Z'),
      fact(4, 'session.unpinned', { sessionId: 's-1' }, '2026-12-09T12:01:00.000Z'),
    ];
    const result = await capabilityOf('sessions.list').run({}, contextFor([], { facts }));
    expect(result.sessions.map((session) => session.id)).toEqual(['s-2', 's-1']);
  });

  it('sessions.start titles a session sent without text Untitled', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.start').run(
      {},
      contextFor(emitted, { triggerFact: fact(1, 'chat-ui.promptSubmitted', { text: '' }) }),
    );
    expect((emitted[0].payload as { title: string }).title).toBe('Untitled');
  });

  it('sessions.start folds the model the prompt carries and leaves one off when it names none', async () => {
    const withModel: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.start').run(
      {},
      contextFor(withModel, {
        triggerFact: fact(1, 'chat-ui.promptSubmitted', {
          text: 'Hello',
          model: 'stub-chat',
          contextTokens: 8192,
        }),
      }),
    );
    expect(withModel[1]).toMatchObject({
      type: 'session.prompt.submitted',
      payload: { model: 'stub-chat', contextTokens: 8192 },
    });
    const withoutModel: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.start').run(
      {},
      contextFor(withoutModel, {
        triggerFact: fact(1, 'chat-ui.promptSubmitted', { text: 'Hello' }),
      }),
    );
    expect('model' in (withoutModel[1].payload as Record<string, unknown>)).toBe(false);
  });

  it('sessions.selectModel records the model the trigger carries', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const ctx = contextFor(emitted, {
      triggerFact: fact(1, 'chat-ui.modelSelected', {
        sessionId: 's-1',
        model: 'stub-tiny',
        contextTokens: 4096,
      }),
    });
    const result = await capabilityOf('sessions.selectModel').run({}, ctx);
    expect(result).toEqual({ sessionId: 's-1' });
    expect(emitted).toEqual([
      {
        type: 'session.modelSelected',
        payload: { sessionId: 's-1', model: 'stub-tiny', contextTokens: 4096 },
      },
    ]);
  });

  it('sessions.selectModel names the failure when no model is known', async () => {
    await expect(
      capabilityOf('sessions.selectModel').run({ sessionId: 's-1' }, contextFor([])),
    ).rejects.toThrow(/no model/);
  });

  it('sessions.getHistory reports the model the session runs on, the last selection winning', async () => {
    const facts = [
      fact(1, 'session.started', { sessionId: 's-1', title: 'One' }),
      fact(2, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Hello',
        model: 'stub-chat',
        contextTokens: 8192,
      }),
      fact(3, 'session.modelSelected', {
        sessionId: 's-1',
        model: 'stub-tiny',
        contextTokens: 4096,
      }),
      fact(4, 'session.started', { sessionId: 's-2', title: 'Two' }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(result.model).toBe('stub-tiny');
    expect(result.contextTokens).toBe(4096);
    const unselected = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-2' },
      contextFor([], { facts }),
    );
    expect(unselected.model).toBeUndefined();
  });

  it('sessions.enqueue records the waiting prompt the trigger carries', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const ctx = contextFor(emitted, {
      triggerFact: fact(1, 'chat-ui.promptQueued', {
        sessionId: 's-1',
        text: 'While you work',
        model: 'stub-tiny',
        contextTokens: 4096,
      }),
    });
    const result = await capabilityOf('sessions.enqueue').run({}, ctx);
    expect(result.sessionId).toBe('s-1');
    expect(result.queuedPromptId).toMatch(/^q-/);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({
      type: 'session.prompt.queued',
      payload: {
        sessionId: 's-1',
        queuedPromptId: result.queuedPromptId,
        text: 'While you work',
        model: 'stub-tiny',
        contextTokens: 4096,
      },
    });
  });

  it('sessions.enqueue leaves the model off when the trigger names none', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.enqueue').run(
      {},
      contextFor(emitted, {
        triggerFact: fact(1, 'chat-ui.promptQueued', { sessionId: 's-1', text: 'Hello' }),
      }),
    );
    expect('model' in (emitted[0].payload as Record<string, unknown>)).toBe(false);
  });

  it('sessions.enqueue names the failure when the trigger carries no prompt', async () => {
    await expect(
      capabilityOf('sessions.enqueue').run(
        {},
        contextFor([], {
          triggerFact: fact(1, 'chat-ui.promptQueued', { sessionId: 's-1' }),
        }),
      ),
    ).rejects.toThrow(/no prompt/);
  });

  it('sessions.unqueue records the queued prompt leaving, as the removal fact names it', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const ctx = contextFor(emitted, {
      triggerFact: fact(1, 'chat-ui.queuedPromptRemoved', {
        sessionId: 's-1',
        queuedPromptId: 'q-1',
      }),
    });
    const result = await capabilityOf('sessions.unqueue').run({}, ctx);
    expect(result).toEqual({ sessionId: 's-1', queuedPromptId: 'q-1' });
    expect(emitted).toEqual([
      { type: 'session.prompt.unqueued', payload: { sessionId: 's-1', queuedPromptId: 'q-1' } },
    ]);
  });

  it('sessions.unqueue names the failure when no queued prompt is named', async () => {
    await expect(
      capabilityOf('sessions.unqueue').run({ sessionId: 's-1' }, contextFor([])),
    ).rejects.toThrow(/no queued prompt id/);
  });

  it('sessions.dequeue pops the head and records it leaving', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const facts = [
      fact(1, 'session.prompt.queued', {
        sessionId: 's-1',
        queuedPromptId: 'q-1',
        text: 'First',
      }),
      fact(2, 'session.prompt.queued', {
        sessionId: 's-1',
        queuedPromptId: 'q-2',
        text: 'Second',
        model: 'stub-tiny',
        contextTokens: 4096,
      }),
      fact(3, 'session.prompt.unqueued', { sessionId: 's-1', queuedPromptId: 'q-1' }),
    ];
    const ctx = contextFor(emitted, {
      facts,
      triggerFact: fact(4, 'session.reply.completed', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Done',
      }),
    });
    const result = await capabilityOf('sessions.dequeue').run({}, ctx);
    expect(result).toEqual({
      sessionId: 's-1',
      queuedPromptId: 'q-2',
      text: 'Second',
      model: 'stub-tiny',
      contextTokens: 4096,
    });
    expect(emitted).toEqual([
      { type: 'session.prompt.unqueued', payload: { sessionId: 's-1', queuedPromptId: 'q-2' } },
    ]);
  });

  it('sessions.dequeue answers the session alone when the queue is empty', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('sessions.dequeue').run(
      { sessionId: 's-1' },
      contextFor(emitted),
    );
    expect(result).toEqual({ sessionId: 's-1' });
    expect(emitted).toEqual([]);
  });

  it('sessions.getHistory folds the queue in the order the prompts arrived', async () => {
    const facts = [
      fact(1, 'session.prompt.queued', {
        sessionId: 's-1',
        queuedPromptId: 'q-1',
        text: 'First',
      }),
      fact(2, 'session.prompt.queued', {
        sessionId: 's-1',
        queuedPromptId: 'q-2',
        text: 'Second',
      }),
      fact(3, 'session.prompt.unqueued', { sessionId: 's-1', queuedPromptId: 'q-1' }),
      fact(4, 'session.prompt.queued', {
        sessionId: 's-2',
        queuedPromptId: 'q-3',
        text: 'Another session',
      }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(result.queuedPrompts).toEqual([{ id: 'q-2', text: 'Second' }]);
  });

  it('sessions.getHistory gives a fork an empty queue', async () => {
    const facts = [
      fact(1, 'session.prompt.queued', {
        sessionId: 's-1',
        queuedPromptId: 'q-1',
        text: 'Parent waits',
      }),
      fact(2, 'session.forked', {
        parentSessionId: 's-1',
        forkAtFactId: null,
        newSessionId: 's-2',
        newTitle: null,
      }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-2' },
      contextFor([], { facts }),
    );
    expect(result.queuedPrompts).toEqual([]);
  });

  it('sessions.getHistory places a compaction before the exchange it kept', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Older',
      }),
      fact(
        2,
        'session.reply.completed',
        { sessionId: 's-1', exchangeId: 'e-1', text: 'Older answer' },
        '2026-12-09T10:00:05.000Z',
      ),
      fact(3, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-2',
        text: 'In flight',
      }),
      fact(4, 'context.compacted', {
        sessionId: 's-1',
        replaced: 1,
        summary: 'One turn',
        keptExchangeId: 'e-2',
      }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(
      result.entries.map((entry) => (entry.kind === 'compacted' ? 'compacted' : entry.id)),
    ).toEqual(['e-1', 'compacted', 'e-2']);
  });

  it('sessions.getHistory places a compaction it names no kept exchange where it landed', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Hello',
      }),
      fact(2, 'context.compacted', {
        sessionId: 's-1',
        replaced: 1,
        summary: 'One turn',
      }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(result.entries.map((entry) => entry.kind)).toEqual(['exchange', 'compacted']);
  });

  it('sessions.dequeue waits while the session has an exchange still open', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const facts = [
      fact(1, 'session.prompt.queued', {
        sessionId: 's-1',
        queuedPromptId: 'q-1',
        text: 'Waiting',
      }),
      fact(2, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Working',
      }),
    ];
    const result = await capabilityOf('sessions.dequeue').run(
      { sessionId: 's-1' },
      contextFor(emitted, { facts }),
    );
    expect(result).toEqual({ sessionId: 's-1' });
    expect(emitted).toEqual([]);
  });

  it('sessions.start leaves off a model and a window the history could not carry', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.start').run(
      {},
      contextFor(emitted, {
        triggerFact: fact(1, 'chat-ui.promptSubmitted', {
          text: 'Hello',
          model: '',
          contextTokens: 1.5,
        }),
      }),
    );
    expect('model' in (emitted[1].payload as Record<string, unknown>)).toBe(false);
    expect('contextTokens' in (emitted[1].payload as Record<string, unknown>)).toBe(false);
  });

  it('sessions.enqueue leaves off a window the history could not carry', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.enqueue').run(
      {},
      contextFor(emitted, {
        triggerFact: fact(1, 'chat-ui.promptQueued', {
          sessionId: 's-1',
          text: 'Hello',
          model: 'stub-chat',
          contextTokens: 0,
        }),
      }),
    );
    expect(emitted[0]).toMatchObject({
      type: 'session.prompt.queued',
      payload: { model: 'stub-chat' },
    });
    expect((emitted[0].payload as Record<string, unknown>).contextTokens).toBeUndefined();
  });

  it('sessions.selectModel names the failure when the window is not a positive whole number', async () => {
    await expect(
      capabilityOf('sessions.selectModel').run(
        {},
        contextFor([], {
          triggerFact: fact(1, 'chat-ui.modelSelected', {
            sessionId: 's-1',
            model: 'stub-chat',
            contextTokens: 1.5,
          }),
        }),
      ),
    ).rejects.toThrow(/no model/);
  });

  it('sessions.rename and sessions.archive record their facts', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.rename').run(
      { sessionId: 's-1', title: 'New title' },
      contextFor(emitted),
    );
    await capabilityOf('sessions.archive').run({ sessionId: 's-1' }, contextFor(emitted));
    expect(emitted).toEqual([
      { type: 'session.renamed', payload: { sessionId: 's-1', title: 'New title' } },
      { type: 'session.archived', payload: { sessionId: 's-1' } },
    ]);
  });

  it('sessions.rename and sessions.archive read what a flow leaves to the trigger fact', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const ctx = contextFor(emitted, {
      triggerFact: fact(1, 'chat-ui.renameRequested', {
        sessionId: 's-1',
        title: 'From the trigger',
      }),
    });
    await capabilityOf('sessions.rename').run({}, ctx);
    await capabilityOf('sessions.archive').run({}, ctx);
    expect(emitted).toEqual([
      { type: 'session.renamed', payload: { sessionId: 's-1', title: 'From the trigger' } },
      { type: 'session.archived', payload: { sessionId: 's-1' } },
    ]);
  });

  it('sessions.rename names the failure when no title is known', async () => {
    await expect(capabilityOf('sessions.rename').run({}, contextFor([]))).rejects.toThrow(
      /no title/,
    );
  });

  it('sessions.pin and sessions.unpin record their facts', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.pin').run({ sessionId: 's-1' }, contextFor(emitted));
    await capabilityOf('sessions.unpin').run({ sessionId: 's-1' }, contextFor(emitted));
    expect(emitted).toEqual([
      { type: 'session.pinned', payload: { sessionId: 's-1' } },
      { type: 'session.unpinned', payload: { sessionId: 's-1' } },
    ]);
  });

  it('sessions.recordInterruptedTurns records a failed reply for each exchange left open', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const facts = [
      fact(1, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-1', text: 'First' }),
      fact(2, 'session.reply.completed', { sessionId: 's-1', exchangeId: 'e-1', text: 'Done' }),
      fact(3, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-2', text: 'Cut off' }),
      fact(4, 'session.prompt.submitted', {
        sessionId: 's-2',
        exchangeId: 'e-3',
        text: 'Also cut',
      }),
    ];
    const result = await capabilityOf('sessions.recordInterruptedTurns').run(
      {},
      contextFor(emitted, { facts }),
    );
    expect(result).toEqual({ interrupted: 2 });
    expect(emitted).toEqual([
      {
        type: 'session.reply.failed',
        payload: {
          sessionId: 's-1',
          exchangeId: 'e-2',
          partialText: '',
          reason: 'interrupted by quitting',
        },
      },
      {
        type: 'session.reply.failed',
        payload: {
          sessionId: 's-2',
          exchangeId: 'e-3',
          partialText: '',
          reason: 'interrupted by quitting',
        },
      },
    ]);
  });

  it('sessions.recordInterruptedTurns records nothing when every exchange has its reply', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const facts = [
      fact(1, 'session.prompt.submitted', { sessionId: 's-1', exchangeId: 'e-1', text: 'First' }),
      fact(2, 'session.reply.stopped', { sessionId: 's-1', exchangeId: 'e-1', partialText: 'Hi' }),
    ];
    const result = await capabilityOf('sessions.recordInterruptedTurns').run(
      {},
      contextFor(emitted, { facts }),
    );
    expect(result).toEqual({ interrupted: 0 });
    expect(emitted).toHaveLength(0);
  });

  it('sessions.recordReplyOutcome records the state the flow names', async () => {
    const completed: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.recordReplyOutcome').run(
      { sessionId: 's-1', exchangeId: 'e-1', state: 'completed', text: 'Done' },
      contextFor(completed),
    );
    const stopped: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.recordReplyOutcome').run(
      { state: 'stopped', text: 'Half' },
      contextFor(stopped, {
        triggerFact: fact(1, 'chat-ui.stopRequested', {
          sessionId: 's-1',
          exchangeId: 'e-1',
          streamId: 'st-1',
        }),
      }),
    );
    expect(completed[0]).toMatchObject({
      type: 'session.reply.completed',
      payload: { sessionId: 's-1', exchangeId: 'e-1', text: 'Done' },
    });
    expect(stopped[0]).toMatchObject({
      type: 'session.reply.stopped',
      payload: { sessionId: 's-1', exchangeId: 'e-1', partialText: 'Half' },
    });
  });

  it('sessions.recordReplyOutcome records the thought only when the reply thought one', async () => {
    const withThought: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.recordReplyOutcome').run(
      {
        sessionId: 's-1',
        exchangeId: 'e-1',
        state: 'completed',
        text: 'Done',
        thinking: 'I weighed the options',
      },
      contextFor(withThought),
    );
    const without: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.recordReplyOutcome').run(
      { sessionId: 's-1', exchangeId: 'e-1', state: 'completed', text: 'Done' },
      contextFor(without),
    );
    expect(withThought[0]).toEqual({
      type: 'session.reply.completed',
      payload: {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Done',
        thinking: 'I weighed the options',
      },
    });
    expect(without[0].payload).not.toHaveProperty('thinking');
  });

  it('sessions.recordReplyOutcome records a reply that ended with tool calls', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await capabilityOf('sessions.recordReplyOutcome').run(
      {
        sessionId: 's-1',
        exchangeId: 'e-1',
        state: 'toolCalls',
        text: 'Let me check',
        calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
        routes: [{ name: 'srv--add', serverId: 'srv', tool: 'add' }],
      },
      contextFor(emitted),
    );
    expect(emitted).toEqual([
      {
        type: 'session.toolCalls',
        payload: {
          sessionId: 's-1',
          exchangeId: 'e-1',
          text: 'Let me check',
          calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
          routes: [{ name: 'srv--add', serverId: 'srv', tool: 'add' }],
        },
      },
    ]);
  });

  it('sessions.recordReplyOutcome names the failure when a tool-call reply carries no calls', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await expect(
      capabilityOf('sessions.recordReplyOutcome').run(
        { sessionId: 's-1', exchangeId: 'e-1', state: 'toolCalls' },
        contextFor(emitted),
      ),
    ).rejects.toThrow(/no calls/);
    expect(emitted).toHaveLength(0);
  });

  it('sessions.getHistory folds the tool-call hops with the results under them', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Add 1 and 2',
      }),
      fact(2, 'session.toolCalls', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Let me check',
        calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
        routes: [{ name: 'srv--add', serverId: 'srv', tool: 'add' }],
      }),
      fact(3, 'session.toolResults', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        results: [{ callId: 'call-1', state: 'completed', text: '3' }],
      }),
      fact(
        4,
        'session.reply.completed',
        { sessionId: 's-1', exchangeId: 'e-1', text: 'The sum is 3' },
        '2026-12-09T10:00:05.000Z',
      ),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(result.entries[0]).toMatchObject({
      kind: 'exchange',
      hops: [
        {
          text: 'Let me check',
          calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
          results: [{ callId: 'call-1', state: 'completed', text: '3' }],
        },
      ],
      reply: { state: 'done', text: 'The sum is 3' },
    });
  });

  it('sessions.getHistory names the exchange a turn is still working on', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'First',
      }),
      fact(2, 'session.reply.completed', { sessionId: 's-1', exchangeId: 'e-1', text: 'Done' }),
      fact(3, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-2',
        text: 'Second',
      }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(result.openExchangeId).toBe('e-2');
  });

  it('sessions.getHistory names no open exchange once every reply landed', async () => {
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'First',
      }),
      fact(2, 'session.reply.completed', { sessionId: 's-1', exchangeId: 'e-1', text: 'Done' }),
    ];
    const result = await capabilityOf('sessions.getHistory').run(
      { sessionId: 's-1' },
      contextFor([], { facts }),
    );
    expect(result.openExchangeId).toBeUndefined();
  });

  it('sessions.appendToolResults stores the results and records the round complete', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Add 1 and 2',
      }),
      fact(2, 'session.toolCalls', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: '',
        calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
      }),
    ];
    const result = await capabilityOf('sessions.appendToolResults').run(
      {
        sessionId: 's-1',
        exchangeId: 'e-1',
        results: [{ callId: 'call-1', state: 'completed', text: '3' }],
      },
      contextFor(emitted, { facts, includeEmitted: true }),
    );
    expect(result).toEqual({ sessionId: 's-1', exchangeId: 'e-1', complete: true });
    expect(emitted).toEqual([
      {
        type: 'session.toolResults',
        payload: {
          sessionId: 's-1',
          exchangeId: 'e-1',
          results: [{ callId: 'call-1', state: 'completed', text: '3' }],
        },
      },
      {
        type: 'session.toolRoundComplete',
        payload: { sessionId: 's-1', exchangeId: 'e-1' },
      },
    ]);
  });

  it('sessions.appendToolResults completes the round when the log read would truncate', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    // Ninety-eight filler facts from earlier sessions fill seqs 1-98; the live exchange's
    // prompt (99) and tool call (100) sit just under the cap, and the result the capability
    // appends becomes the 101st fact — the one a single capped read drops.
    const facts: FactDto[] = [];
    for (let i = 0; i < 49; i += 1) {
      facts.push(
        fact(1 + i * 2, 'session.prompt.submitted', {
          sessionId: 's-old',
          exchangeId: `e-old-${i}`,
          text: 'earlier',
        }),
      );
      facts.push(
        fact(2 + i * 2, 'session.reply.done', {
          sessionId: 's-old',
          exchangeId: `e-old-${i}`,
          state: 'done',
          text: 'earlier reply',
          finishedAt: '2026-12-09T10:00:00.000Z',
        }),
      );
    }
    facts.push(
      fact(99, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Add 1 and 2',
      }),
    );
    facts.push(
      fact(100, 'session.toolCalls', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: '',
        calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
      }),
    );
    const result = await capabilityOf('sessions.appendToolResults').run(
      {
        sessionId: 's-1',
        exchangeId: 'e-1',
        results: [{ callId: 'call-1', state: 'completed', text: '3' }],
      },
      logContextFor(emitted, facts),
    );
    expect(result).toEqual({ sessionId: 's-1', exchangeId: 'e-1', complete: true });
    expect(emitted.map((one) => one.type)).toContain('session.toolRoundComplete');
  });

  it('sessions.appendToolResults leaves a pending call waiting and the round open', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const facts = [
      fact(1, 'session.prompt.submitted', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: 'Add 1 and 2',
      }),
      fact(2, 'session.toolCalls', {
        sessionId: 's-1',
        exchangeId: 'e-1',
        text: '',
        calls: [
          { id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } },
          { id: 'call-2', name: 'srv--add', arguments: { a: 3, b: 4 } },
        ],
      }),
    ];
    const result = await capabilityOf('sessions.appendToolResults').run(
      {
        results: [
          { callId: 'call-1', state: 'completed', text: '3' },
          { callId: 'call-2', state: 'pending', approvalId: 'appr-1' },
        ],
      },
      contextFor(emitted, {
        facts,
        includeEmitted: true,
        triggerFact: fact(3, 'session.toolCalls', {
          sessionId: 's-1',
          exchangeId: 'e-1',
          text: '',
          calls: [],
        }),
      }),
    );
    expect(result).toEqual({ sessionId: 's-1', exchangeId: 'e-1', complete: false });
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual({
      type: 'session.toolResults',
      payload: {
        sessionId: 's-1',
        exchangeId: 'e-1',
        results: [{ callId: 'call-1', state: 'completed', text: '3' }],
      },
    });
  });

  it('sessions.appendToolResults names the failure when no exchange is known', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    await expect(
      capabilityOf('sessions.appendToolResults').run(
        { sessionId: 's-1', results: [{ callId: 'call-1', state: 'completed' }] },
        contextFor(emitted),
      ),
    ).rejects.toThrow(/no exchange id/);
    expect(emitted).toHaveLength(0);
  });
});
