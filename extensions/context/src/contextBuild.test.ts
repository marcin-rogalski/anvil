import type { CallContext, FactDto } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) {
    throw new Error(`the extension declares no capability "${id}"`);
  }
  return found;
};

const contextBuild = capabilityOf('context.build');

const profileOf = (model: string, contextWindow: number) => ({
  model,
  modelRef: 'provider.chat',
  contextWindow,
  capabilities: ['llm'],
  preferences: {},
});

const fact = (type: string, payload: unknown): FactDto => ({
  id: `fact-${type}`,
  seq: 1,
  time: '2026-12-07T00:00:00.000Z',
  type,
  source: 'view',
  traceId: 'trace-test',
  priority: 'normal',
  payload,
});

const threadFacts = (count: number, noteLength: number): FactDto[] =>
  Array.from({ length: count }, (_, index) =>
    fact('chat.prompt', { threadId: 'thread-1', index, note: 'x'.repeat(noteLength) }),
  );

const togglesFor = (overrides: Record<string, unknown> = {}) => ({
  persona: 'You are a test assistant.',
  notes: true,
  rag: true,
  ...overrides,
});

const settingsFor = (models: Record<string, unknown>) => ({ reservedTokens: 1024, models });

const contextFor = (options: {
  settings?: unknown;
  triggerFact?: FactDto;
  facts?: FactDto[];
  blackboard?: Record<string, unknown>;
  emitted?: { type: string; payload: unknown }[];
}): CallContext => ({
  traceId: 'trace-test',
  capabilityId: 'context.build',
  triggerFact: options.triggerFact,
  signal: new AbortController().signal,
  settings: options.settings,
  openStream: async () => {
    throw new Error('openStream is never used by this capability');
  },
  attach: () => {
    throw new Error('attach is never used by this capability');
  },
  emit: async (input) => {
    options.emitted?.push({ type: input.type, payload: input.payload });
    return { status: 'recorded', factId: 'fact-emitted', seq: 2 };
  },
  broadcast: () => {},
  listFacts: async () => options.facts ?? [],
  provide: () => {},
  use: async (key) => {
    if (options.blackboard !== undefined && key in options.blackboard) {
      return options.blackboard[key];
    }
    throw new Error(`blackboard key "${key}" has no provider`);
  },
  set: () => {},
  get: () => undefined,
  logger: { info: () => {}, warn: () => {}, error: () => {} },
});

describe('context.build', () => {
  it('orders the layers from the fixed prefix to the prompt', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const output = await contextBuild.run(
      {},
      contextFor({
        settings: settingsFor({ 'test-model': togglesFor() }),
        triggerFact: fact('chat.prompt', { text: 'hello', threadId: 'thread-1' }),
        facts: [fact('model.selected', profileOf('test-model', 100000)), ...threadFacts(3, 40)],
        blackboard: { session: { threadId: 'thread-1' }, memoryHits: ['a memory hit'] },
        emitted,
      }),
    );

    expect(output.plan.messages.map((message) => message.role)).toEqual([
      'system',
      'system',
      'system',
      'system',
      'user',
    ]);
    expect(output.plan.messages[0]?.content).toBe('You are a test assistant.');
    expect(output.plan.messages[1]?.content).toContain('thread-1');
    expect(output.plan.messages[2]?.content).toContain('Notes:');
    expect(output.plan.messages[3]?.content).toContain('Memory:');
    expect(output.plan.messages[4]).toEqual({ role: 'user', content: 'hello' });
    expect(output.modelRef).toBe('provider.chat');
    expect(emitted).toEqual([
      {
        type: 'context.built',
        payload: { model: 'test-model', modelRef: 'provider.chat', plan: output.plan },
      },
    ]);
  });

  it('drops the layers the lean profile budget cannot keep', async () => {
    const conversation = {
      settings: settingsFor({ 'full-model': togglesFor(), 'lean-model': togglesFor() }),
      triggerFact: fact('chat.prompt', { text: 'hello', threadId: 'thread-1' }),
      blackboard: { session: { threadId: 'thread-1' }, memoryHits: ['a memory hit'] },
    };
    const tail = threadFacts(10, 2000);

    const full = await contextBuild.run(
      {},
      contextFor({
        ...conversation,
        facts: [fact('model.selected', profileOf('full-model', 100000)), ...tail],
      }),
    );
    const lean = await contextBuild.run(
      {},
      contextFor({
        ...conversation,
        facts: [fact('model.selected', profileOf('lean-model', 2000)), ...tail],
      }),
    );

    expect(full.plan.messages).toHaveLength(5);
    expect(lean.plan.messages.length).toBeLessThan(full.plan.messages.length);
    expect(lean.plan.messages[0]?.content).toBe('You are a test assistant.');
    expect(lean.plan.messages.at(-1)).toEqual({ role: 'user', content: 'hello' });
    expect(lean.plan.messages.map((message) => message.content).join('\n')).not.toContain('Notes:');
  });

  it('never reads the model name to pick layers', async () => {
    const settings = settingsFor({
      'flash-ultra-pro': togglesFor({ persona: '', notes: false, rag: false }),
      'tiny-lite': togglesFor(),
    });
    const shared = {
      settings,
      triggerFact: fact('chat.prompt', { text: 'hello', threadId: 'thread-1' }),
      blackboard: { session: { threadId: 'thread-1' }, memoryHits: ['a memory hit'] },
    };
    const tail = threadFacts(3, 40);

    const ultra = await contextBuild.run(
      {},
      contextFor({
        ...shared,
        facts: [fact('model.selected', profileOf('flash-ultra-pro', 100000)), ...tail],
      }),
    );
    const lite = await contextBuild.run(
      {},
      contextFor({
        ...shared,
        facts: [fact('model.selected', profileOf('tiny-lite', 100000)), ...tail],
      }),
    );

    // The pro-sounding model gets the bare plan — session plus prompt, no toggled
    // layers — and the lite-sounding one every layer: the plan follows the
    // configuration, never the name.
    expect(ultra.plan.messages.map((message) => message.role)).toEqual(['system', 'user']);
    expect(ultra.plan.messages[0]?.content).toContain('Session:');
    expect(lite.plan.messages).toHaveLength(5);
  });

  it('omits the layers nothing provides', async () => {
    const output = await contextBuild.run(
      {},
      contextFor({
        settings: settingsFor({}),
        triggerFact: fact('chat.prompt', { text: 'hello' }),
        facts: [fact('model.selected', profileOf('test-model', 100000))],
      }),
    );

    expect(output.plan.messages).toEqual([{ role: 'user', content: 'hello' }]);
  });

  it('fails when no model is selected', async () => {
    await expect(
      contextBuild.run(
        {},
        contextFor({
          settings: settingsFor({}),
          triggerFact: fact('chat.prompt', { text: 'hello' }),
          facts: [],
        }),
      ),
    ).rejects.toThrow('no model selected');
  });

  it('fails without a prompt trigger', async () => {
    await expect(
      contextBuild.run(
        {},
        contextFor({
          settings: settingsFor({}),
          facts: [fact('model.selected', profileOf('test-model', 100000))],
        }),
      ),
    ).rejects.toThrow('chat.prompt trigger');
  });

  it('fails when the prompt alone cannot fit the budget', async () => {
    await expect(
      contextBuild.run(
        {},
        contextFor({
          settings: settingsFor({
            'tiny-model': togglesFor({ persona: '', notes: false, rag: false }),
          }),
          triggerFact: fact('chat.prompt', { text: 'x'.repeat(20000), threadId: 'thread-1' }),
          facts: [fact('model.selected', profileOf('tiny-model', 2000))],
        }),
      ),
    ).rejects.toThrow('cannot fit the prompt');
  });
});
