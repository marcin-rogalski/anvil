import type { CallContext, FactDto } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

const contextFor = (emitted: { type: string; payload: unknown }[]): CallContext =>
  ({
    emit: async (fact: { type: string; payload: unknown }) => {
      emitted.push({ type: fact.type, payload: fact.payload });
      return { status: 'recorded' };
    },
    listFacts: async () => [],
    provide: () => {},
    use: async () => {
      throw new Error('use is never used by this capability');
    },
    set: () => {},
    get: () => undefined,
    feedViews: () => {},
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }) as unknown as CallContext;

describe('sessions extension', () => {
  it('declares the fact types and capabilities in the manifest', () => {
    expect(manifest.id).toBe('anvil.sessions');
    expect(manifest.contributions.factTypes).toHaveLength(6);
    expect(manifest.contributions.capabilities).toHaveLength(5);
  });

  it('sessions.list returns an empty list for now', async () => {
    const capability = capabilityOf('sessions.list');
    const result = await capability.run({}, contextFor([]));
    expect(result).toEqual({ sessions: [] });
  });

  it('sessions.getHistory returns empty for now', async () => {
    const capability = capabilityOf('sessions.getHistory');
    const result = await capability.run({ sessionId: 's-1' }, contextFor([]));
    expect(result).toEqual({ entries: [], queuedPrompts: [] });
  });

  it('sessions.fork records the fork fact', async () => {
    const capability = capabilityOf('sessions.fork');
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capability.run(
      { sessionId: 's-1', forkAtFactId: 'f-1', newTitle: 'Fork' },
      contextFor(emitted),
    );
    expect(emitted).toEqual([
      {
        type: 'session.forked',
        payload: {
          parentSessionId: 's-1',
          forkAtFactId: 'f-1',
          newTitle: 'Fork',
        },
      },
    ]);
    expect(result).toEqual({ newSessionId: 'fork-placeholder' });
  });

  it('sessions.pin records the pin fact', async () => {
    const capability = capabilityOf('sessions.pin');
    const emitted: { type: string; payload: unknown }[] = [];
    await capability.run({ sessionId: 's-1' }, contextFor(emitted));
    expect(emitted).toEqual([{ type: 'session.pinned', payload: { sessionId: 's-1' } }]);
  });

  it('sessions.unpin records the unpin fact', async () => {
    const capability = capabilityOf('sessions.unpin');
    const emitted: { type: string; payload: unknown }[] = [];
    await capability.run({ sessionId: 's-1' }, contextFor(emitted));
    expect(emitted).toEqual([{ type: 'session.unpinned', payload: { sessionId: 's-1' } }]);
  });
});
