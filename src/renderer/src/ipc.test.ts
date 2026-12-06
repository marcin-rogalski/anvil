import { getIpcClient } from '@anvil/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerIpcBridge } from './ipc';

const validFact = {
  id: '01J0',
  seq: 1,
  time: '2026-12-06T00:00:00.000Z',
  type: 'system.ping',
  source: 'system',
  traceId: 'trace-1',
  payload: {},
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('registerIpcBridge', () => {
  it('wires the preload bridge so views can invoke through it', async () => {
    vi.stubGlobal('window', {
      anvil: {
        invoke: async (): Promise<unknown> => ({ facts: [validFact], hasMore: false }),
        on: () => () => undefined,
      },
    });
    registerIpcBridge();
    await expect(getIpcClient().invoke('facts.list', {})).resolves.toEqual({
      facts: [validFact],
      hasMore: false,
    });
  });

  it('refuses to register when the preload never exposed the bridge', () => {
    vi.stubGlobal('window', {});
    expect(() => registerIpcBridge()).toThrow('the preload bridge is missing');
  });
});
