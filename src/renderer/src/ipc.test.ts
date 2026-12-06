import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anvil } from './ipc';

type Listener = (payload: unknown) => void;

let listeners: { event: string; handler: Listener }[] = [];
let nextResponse: unknown;

const raw = {
  invoke: async (_channel: string, _request: unknown): Promise<unknown> => nextResponse,
  on: (event: string, handler: Listener) => {
    listeners.push({ event, handler });
    return () => {
      listeners = listeners.filter((entry) => entry.handler !== handler);
    };
  },
};

const deliver = (event: string, payload: unknown): void => {
  for (const entry of listeners.filter((listener) => listener.event === event)) {
    entry.handler(payload);
  }
};

const validFact = {
  id: '01J0',
  seq: 1,
  time: '2026-12-06T00:00:00.000Z',
  type: 'system.ping',
  source: 'system',
  traceId: 'trace-1',
  payload: {},
};

beforeEach(() => {
  listeners = [];
  nextResponse = undefined;
  vi.stubGlobal('window', { anvil: raw });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the renderer ipc client', () => {
  it('returns a response the contract accepts', async () => {
    nextResponse = { facts: [validFact], hasMore: false };
    await expect(anvil.invoke('facts.list', {})).resolves.toEqual({
      facts: [validFact],
      hasMore: false,
    });
  });

  it('refuses a response the contract rejects', async () => {
    nextResponse = { facts: 'nope', hasMore: false };
    await expect(anvil.invoke('facts.list', {})).rejects.toThrow();
  });

  it('delivers a validated event payload', () => {
    const seen: unknown[] = [];
    anvil.on('facts.appended', (payload) => seen.push(payload));
    deliver('facts.appended', { fact: validFact });
    expect(seen).toEqual([{ fact: validFact }]);
  });

  it('stops delivering after unsubscribe', () => {
    const seen: unknown[] = [];
    const off = anvil.on('facts.appended', (payload) => seen.push(payload));
    off();
    deliver('facts.appended', { fact: validFact });
    expect(seen).toEqual([]);
    expect(listeners).toHaveLength(0);
  });
});
