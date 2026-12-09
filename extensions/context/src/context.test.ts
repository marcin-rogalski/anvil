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

  it('context.describe answers the same plan with its layers', async () => {
    const facts: FactDto[] = [
      {
        id: 'f-1',
        seq: 1,
        time: '2026-12-09T10:00:00.000Z',
        type: 'session.prompt.submitted',
        source: 'system',
        traceId: 't-1',
        payload: { sessionId: 's-1', exchangeId: 'e-1', text: 'Hello there' },
      },
    ];
    const ctx = contextFor([], {
      facts,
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
    const result = await capabilityOf('context.describe').run({}, ctx);
    expect(result.sessionId).toBe('s-1');
    expect(result.layers.map((layer) => layer.name)).toEqual(['Persona', 'History', 'Attachments']);
    expect(result.layers[1].tokens).toBeGreaterThan(0);
    expect(result.windowTokens).toBeGreaterThan(0);
  });

  it('context.compact records the summary as a fact', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const facts: FactDto[] = [
      {
        id: 'f-1',
        seq: 1,
        time: '2026-12-09T10:00:00.000Z',
        type: 'session.prompt.submitted',
        source: 'system',
        traceId: 't-1',
        payload: { sessionId: 's-1', exchangeId: 'e-1', text: 'Hello there' },
      },
    ];
    const result = await capabilityOf('context.compact').run(
      { sessionId: 's-1' },
      contextFor(emitted, { facts }),
    );
    expect(result.replaced).toBe(1);
    expect(emitted[0].type).toBe('context.compacted');
    expect((emitted[0].payload as { replaced: number }).replaced).toBe(1);
  });

  it('context.compact records nothing when there is nothing to compact', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('context.compact').run(
      { sessionId: 's-1' },
      contextFor(emitted),
    );
    expect(result.replaced).toBe(0);
    expect(emitted).toHaveLength(0);
  });
});
