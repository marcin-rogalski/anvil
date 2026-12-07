import type { CallContext, FactDto } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) {
    throw new Error(`the extension declares no capability "${id}"`);
  }
  return found;
};

const sessionInfo = capabilityOf('session.info');
const replyComplete = capabilityOf('reply.complete');

const fact = (type: string, payload: unknown): FactDto => ({
  id: `fact-${type}`,
  seq: 1,
  time: '2026-12-07T00:00:00.000Z',
  type,
  source: 'view',
  traceId: 'trace-old',
  priority: 'normal',
  payload,
});

const promptFact = (threadId: string | undefined): FactDto =>
  fact('chat.prompt', threadId === undefined ? { text: 'hello' } : { text: 'hello', threadId });

const contextFor = (options: {
  triggerFact?: FactDto;
  facts?: FactDto[];
  emitted?: { type: string; payload: unknown }[];
  emitResult?:
    | { status: 'recorded'; factId: string; seq: number }
    | { status: 'rejected'; reason: string };
  provided?: Record<string, unknown>;
}): CallContext => ({
  traceId: 'trace-run',
  capabilityId: 'session.info',
  triggerFact: options.triggerFact,
  signal: new AbortController().signal,
  settings: undefined,
  openStream: async () => {
    throw new Error('openStream is never used by this capability');
  },
  attach: () => {
    throw new Error('attach is never used by this capability');
  },
  emit: async (input) => {
    options.emitted?.push({ type: input.type, payload: input.payload });
    return options.emitResult ?? { status: 'recorded', factId: 'fact-emitted', seq: 2 };
  },
  broadcast: () => {},
  listFacts: async () => options.facts ?? [],
  provide: (key, factory) => {
    if (options.provided !== undefined) {
      options.provided[key] = factory();
    }
  },
  use: async (key) => {
    if (options.provided !== undefined && key in options.provided) {
      return options.provided[key];
    }
    throw new Error(`blackboard key "${key}" has no provider`);
  },
  set: () => {},
  get: () => undefined,
  logger: { info: () => {}, warn: () => {}, error: () => {} },
});

describe('session.info', () => {
  it('gathers the thread oldest-first and provides it on the blackboard', async () => {
    const provided: Record<string, unknown> = {};
    // Newest first, as a desc query answers, with another thread interleaved.
    const output = await sessionInfo.run(
      {},
      contextFor({
        triggerFact: promptFact('thread-1'),
        facts: [
          fact('reply.completed', { text: 'second', threadId: 'thread-1' }),
          fact('chat.prompt', { text: 'elsewhere', threadId: 'other' }),
          fact('chat.prompt', { text: 'first', threadId: 'thread-1' }),
        ],
        provided,
      }),
    );

    expect(output.threadId).toBe('thread-1');
    expect(output.facts.map((entry) => entry.type)).toEqual(['chat.prompt', 'reply.completed']);
    expect(provided.session).toEqual(output);
  });

  it('leaves the session empty when the prompt names no thread', async () => {
    const output = await sessionInfo.run(
      {},
      contextFor({
        triggerFact: promptFact(undefined),
        facts: [fact('chat.prompt', { text: 'hello' })],
        provided: {},
      }),
    );

    expect(output.threadId).toBeUndefined();
    expect(output.facts).toEqual([]);
  });
});

describe('reply.complete', () => {
  it('records the reply with the thread off the trigger', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const output = await replyComplete.run(
      { streamId: 'stream-1', text: 'hello back', modelRef: 'provider.chat' },
      contextFor({ triggerFact: promptFact('thread-1'), emitted }),
    );

    expect(output).toEqual({ completed: true });
    expect(emitted).toEqual([
      {
        type: 'reply.completed',
        payload: {
          threadId: 'thread-1',
          streamId: 'stream-1',
          modelRef: 'provider.chat',
          text: 'hello back',
        },
      },
    ]);
  });

  it('fails when the reply fact is refused', async () => {
    await expect(
      replyComplete.run(
        { streamId: 'stream-1', text: 'hello back', modelRef: 'provider.chat' },
        contextFor({ emitResult: { status: 'rejected', reason: 'the gate said no' } }),
      ),
    ).rejects.toThrow('reply.completed was not recorded');
  });
});

describe('the agent.turn flow', () => {
  it('routes the selected model through the binding and orders session ahead of context', () => {
    const [flow] = manifest.contributions.flows;
    const nodesById = new Map(flow.nodes.map((node) => [node.id, node]));

    expect(flow.id).toBe('agent.turn');
    expect(flow.trigger).toEqual({ kind: 'event', type: 'chat.prompt' });
    // Declaration order is the tie-break for the two nodes no edge enters: session must
    // provide the blackboard key before context reads it.
    expect(flow.nodes.map((node) => node.id)).toEqual(['session', 'context', 'provider', 'reply']);
    expect(nodesById.get('provider')?.binding).toBe('$input.modelRef');
    expect(flow.edges).toContainEqual({
      from: { node: 'context', output: 'modelRef' },
      to: { node: 'provider', input: 'modelRef' },
    });
  });
});
