import type { CallContext } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

const contextFor = (): CallContext =>
  ({
    emit: async () => ({ status: 'recorded' }),
    listFacts: async () => [],
    provide: () => {},
    use: async () => {
      throw new Error('use is never used');
    },
    set: () => {},
    get: () => undefined,
    feedViews: () => {},
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }) as unknown as CallContext;

describe('context extension', () => {
  it('declares the fact types and capabilities in the manifest', () => {
    expect(manifest.id).toBe('anvil.context');
    expect(manifest.contributions.factTypes).toHaveLength(1);
    expect(manifest.contributions.capabilities).toHaveLength(2);
  });

  it('context.build returns a minimal plan', async () => {
    const capability = capabilityOf('context.build');
    const result = await capability.run(
      { sessionId: 's-1', model: 'test-model', windowTokens: 2048 },
      contextFor(),
    );
    expect(result.model).toBe('test-model');
    expect(result.messages).toHaveLength(1);
  });

  it('context.describe returns layers', async () => {
    const capability = capabilityOf('context.describe');
    const result = await capability.run({ sessionId: 's-1' }, contextFor());
    expect(result.layers).toHaveLength(2);
    expect(result.windowTokens).toBe(2048);
  });
});
