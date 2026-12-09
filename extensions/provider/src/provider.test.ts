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
    openStream: async () => ({
      streamId: 'test-stream',
      push: () => {},
      close: async () => {},
    }),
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

describe('provider extension', () => {
  it('declares the capabilities in the manifest', () => {
    expect(manifest.id).toBe('anvil.provider');
    expect(manifest.contributions.capabilities).toHaveLength(1);
  });

  it('provider.chat returns a stub response', async () => {
    const capability = capabilityOf('provider.chat');
    const result = await capability.run(
      { model: 'test-model', messages: [{ role: 'user', content: 'Hello' }] },
      contextFor(),
    );
    expect(result.text).toContain('Stub response');
    expect(result.streamId).toBe('test-stream');
  });
});
