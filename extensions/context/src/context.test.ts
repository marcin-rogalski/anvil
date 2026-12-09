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
  options: { facts?: FactDto[]; triggerFact?: FactDto } = {},
): CallContext =>
  ({
    emit: async (fact: { type: string; payload: unknown }) => {
      emitted.push({ type: fact.type, payload: fact.payload });
      return { status: 'recorded' };
    },
    listFacts: async () => options.facts ?? [],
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

const history = [
  {
    kind: 'exchange' as const,
    id: 'e-1',
    prompt: 'Hello there',
    promptedAt: '2026-12-09T10:00:00.000Z',
    activity: [],
    reply: {
      state: 'done' as const,
      text: 'Hi there',
      finishedAt: '2026-12-09T10:00:05.000Z',
    },
  },
];

describe('context extension', () => {
  it('declares its capabilities in the manifest', () => {
    expect(manifest.id).toBe('anvil.context');
    expect(manifest.contributions.capabilities).toEqual(
      extension.capabilities.map((entry) => entry.descriptor.id),
    );
  });

  it('context.build plans the persona, the turns and the estimate', async () => {
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history },
      contextFor([]),
    );
    expect(result.messages[0].role).toBe('system');
    expect(result.messages[1]).toMatchObject({ role: 'user', content: 'Hello there' });
    expect(result.messages[2]).toMatchObject({ role: 'assistant', content: 'Hi there' });
    expect(result.tokensUsed).toBeGreaterThan(0);
  });

  it('context.build renders the tool-call hops with the results under them', async () => {
    const result = await capabilityOf('context.build').run(
      {
        sessionId: 's-1',
        history: [
          {
            kind: 'exchange' as const,
            id: 'e-1',
            prompt: 'Add 1 and 2',
            promptedAt: '2026-12-09T10:00:00.000Z',
            activity: [],
            hops: [
              {
                text: 'Let me check',
                calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
                results: [{ callId: 'call-1', state: 'completed' as const, text: '3' }],
              },
            ],
            reply: {
              state: 'done' as const,
              text: 'The sum is 3',
              finishedAt: '2026-12-09T10:00:05.000Z',
            },
          },
        ],
      },
      contextFor([]),
    );
    expect(result.messages.slice(1)).toEqual([
      { role: 'user', content: 'Add 1 and 2' },
      {
        role: 'assistant',
        content: 'Let me check',
        toolCalls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
      },
      { role: 'tool', content: '3', toolCallId: 'call-1' },
      { role: 'assistant', content: 'The sum is 3' },
    ]);
  });

  it('context.build sends a refusal reason as the tool message the model reads', async () => {
    const result = await capabilityOf('context.build').run(
      {
        sessionId: 's-1',
        history: [
          {
            kind: 'exchange' as const,
            id: 'e-1',
            prompt: 'Add 1 and 2',
            promptedAt: '2026-12-09T10:00:00.000Z',
            activity: [],
            hops: [
              {
                text: '',
                calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
                results: [
                  {
                    callId: 'call-1',
                    state: 'failed' as const,
                    reason: 'a human rejected the call',
                  },
                ],
              },
            ],
          },
        ],
      },
      contextFor([]),
    );
    expect(result.messages[3]).toMatchObject({
      role: 'tool',
      content: 'a human rejected the call',
      toolCallId: 'call-1',
    });
  });

  it('context.build skips a hop whose calls the results never answered', async () => {
    const result = await capabilityOf('context.build').run(
      {
        sessionId: 's-1',
        history: [
          {
            kind: 'exchange' as const,
            id: 'e-1',
            prompt: 'Add 1 and 2',
            promptedAt: '2026-12-09T10:00:00.000Z',
            activity: [],
            hops: [
              {
                text: 'Let me check',
                calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
                results: [],
              },
            ],
            reply: {
              state: 'done' as const,
              text: 'Done',
              finishedAt: '2026-12-09T10:00:05.000Z',
            },
          },
        ],
      },
      contextFor([]),
    );
    expect(result.messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant']);
  });

  it('context.describe answers the same plan with its layers', async () => {
    const ctx = contextFor([], {
      triggerFact: {
        id: 'f-2',
        seq: 2,
        time: '2026-12-09T10:00:01.000Z',
        type: 'chat-ui.sessionSelected',
        source: 'view',
        traceId: 't-2',
        payload: { sessionId: 's-1' },
      },
    });
    const result = await capabilityOf('context.describe').run({ history }, ctx);
    expect(result.sessionId).toBe('s-1');
    expect(result.layers.map((layer) => layer.name)).toEqual(['Persona', 'History', 'Attachments']);
    expect(result.layers[1].tokens).toBeGreaterThan(0);
    expect(result.windowTokens).toBeGreaterThan(0);
  });

  it('the meter adds up to the tokens the model is sent, an empty reply included', async () => {
    const withEmptyReply = [
      ...history,
      {
        ...history[0],
        id: 'e-2',
        prompt: 'Stop that',
        reply: { state: 'stopped' as const, text: '', finishedAt: '2026-12-09T10:01:00.000Z' },
      },
    ];
    const built = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: withEmptyReply },
      contextFor([]),
    );
    const described = await capabilityOf('context.describe').run(
      { sessionId: 's-1', history: withEmptyReply },
      contextFor([]),
    );
    expect(described.layers.reduce((total, layer) => total + layer.tokens, 0)).toBe(
      built.tokensUsed,
    );
  });

  it('context.build sends the summary in place of the exchanges a compaction replaced', async () => {
    const compacted = [
      ...history,
      { kind: 'compacted' as const, id: 'c-3', replaced: 1, summary: 'They said hello' },
      { ...history[0], id: 'e-2', prompt: 'And now?', reply: undefined },
    ];
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: compacted },
      contextFor([]),
    );
    const contents = result.messages.map((message) => message.content);
    expect(contents).not.toContain('Hello there');
    expect(contents).not.toContain('Hi there');
    expect(contents.some((content) => content.includes('They said hello'))).toBe(true);
    expect(contents.at(-1)).toBe('And now?');
  });

  it('context.build sends the plan as it stands when it fits the window', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history },
      contextFor(emitted),
    );
    expect(emitted).toHaveLength(0);
    expect(result.model).toBe('anvil-stub');
    expect(result.messages.at(-1)).toMatchObject({ role: 'assistant', content: 'Hi there' });
  });

  it('context.build plans against the model and window the flow names', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const narrower = [
      {
        kind: 'exchange' as const,
        id: 'e-1',
        prompt: `Turn one ${'x'.repeat(400)}`,
        promptedAt: '2026-12-09T10:00:00.000Z',
        activity: [],
        reply: {
          state: 'done' as const,
          text: `Reply one ${'y'.repeat(400)}`,
          finishedAt: '2026-12-09T10:00:05.000Z',
        },
      },
      {
        kind: 'exchange' as const,
        id: 'e-2',
        prompt: 'Does it fit?',
        promptedAt: '2026-12-09T10:01:00.000Z',
        activity: [],
        reply: undefined,
      },
    ];
    // The plan fits the extension's own window but not the one the session runs on.
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: narrower, model: 'named-model', windowTokens: 100 },
      contextFor(emitted),
    );
    expect(result.model).toBe('named-model');
    expect(emitted).toEqual([
      {
        type: 'context.compacted',
        payload: {
          sessionId: 's-1',
          replaced: 1,
          summary: expect.stringContaining('Turn one'),
          keptExchangeId: 'e-2',
        },
      },
    ]);
    expect(result.messages.at(-1)).toMatchObject({ role: 'user', content: 'Does it fit?' });
  });

  it('context.build carries the exchange a compaction kept into the later plan', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    // The history the fold answers after an auto-compaction: the marker sits before the
    // exchange it kept, so the next plan still carries that turn's question and answer.
    const result = await capabilityOf('context.build').run(
      {
        sessionId: 's-1',
        history: [
          ...history,
          { kind: 'compacted' as const, id: 'c-2', replaced: 1, summary: 'They said hello' },
          {
            ...history[0],
            id: 'e-2',
            prompt: 'The kept turn',
            reply: {
              state: 'done' as const,
              text: 'Its answer',
              finishedAt: '2026-12-09T10:01:05.000Z',
            },
          },
          {
            kind: 'exchange' as const,
            id: 'e-3',
            prompt: 'And now?',
            promptedAt: '2026-12-09T10:02:00.000Z',
            activity: [],
            reply: undefined,
          },
        ],
      },
      contextFor(emitted),
    );
    const contents = result.messages.map((message) => message.content);
    expect(contents.some((content) => content === 'The kept turn')).toBe(true);
    expect(contents.some((content) => content === 'Its answer')).toBe(true);
    expect(contents.at(-1)).toBe('And now?');
    expect(emitted).toHaveLength(0);
  });

  it('context.describe reports the model and window the flow names', async () => {
    const result = await capabilityOf('context.describe').run(
      { sessionId: 's-1', history, model: 'named-model', windowTokens: 4096 },
      contextFor([]),
    );
    expect(result.model).toBe('named-model');
    expect(result.windowTokens).toBe(4096);
  });

  it('context.build compacts the session when the plan no longer fits the window', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const olderTurns = 20;
    const currentPrompt = 'Does the plan fit now?';
    const overflowing = [
      ...Array.from({ length: olderTurns }, (_, index) => ({
        kind: 'exchange' as const,
        id: `e-${index + 1}`,
        prompt: `Turn ${index + 1} ${'x'.repeat(900)}`,
        promptedAt: '2026-12-09T10:00:00.000Z',
        activity: [],
        reply: {
          state: 'done' as const,
          text: `Reply ${index + 1} ${'y'.repeat(900)}`,
          finishedAt: '2026-12-09T10:00:05.000Z',
        },
      })),
      {
        kind: 'exchange' as const,
        id: 'e-current',
        prompt: currentPrompt,
        promptedAt: '2026-12-09T10:01:00.000Z',
        activity: [],
        reply: undefined,
      },
    ];
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: overflowing },
      contextFor(emitted),
    );
    // The window the plan is measured against, read from the capability that reports it.
    const described = await capabilityOf('context.describe').run(
      { sessionId: 's-1', history: [] },
      contextFor([]),
    );

    expect(emitted).toEqual([
      {
        type: 'context.compacted',
        payload: {
          sessionId: 's-1',
          replaced: olderTurns,
          summary: expect.stringContaining('Turn 1'),
          keptExchangeId: 'e-current',
        },
      },
    ]);
    // The turn in flight is kept, so the model still sees the question it must answer.
    expect(result.messages.at(-1)).toMatchObject({ role: 'user', content: currentPrompt });
    // The turns before it are summarised away: the first survives in the summary, the last
    // does not, and the plan now fits the window.
    expect(result.messages[1]).toMatchObject({ role: 'system' });
    expect(result.messages.some((message) => message.content.includes('Turn 20'))).toBe(false);
    expect(result.tokensUsed).toBeLessThan(described.windowTokens);
  });

  it('context.compact records the summary of the exchanges since the last compaction', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('context.compact').run(
      {
        sessionId: 's-1',
        history: [
          ...history,
          { kind: 'compacted', id: 'c-3', replaced: 1, summary: 'They said hello' },
          { ...history[0], id: 'e-2', prompt: 'And now?' },
        ],
      },
      contextFor(emitted),
    );
    expect(result.replaced).toBe(1);
    expect(emitted).toEqual([
      {
        type: 'context.compacted',
        payload: { sessionId: 's-1', replaced: 1, summary: expect.stringContaining('And now?') },
      },
    ]);
  });

  it('context.compact records nothing when there is nothing to compact', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('context.compact').run(
      {
        sessionId: 's-1',
        history: [...history, { kind: 'compacted', id: 'c-3', replaced: 1, summary: 'Done' }],
      },
      contextFor(emitted),
    );
    expect(result.replaced).toBe(0);
    expect(emitted).toHaveLength(0);
  });
});
