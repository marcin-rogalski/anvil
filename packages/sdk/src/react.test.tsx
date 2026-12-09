import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createIpcClient, setIpcClient } from './Ipc';
import type { FactDto, RawIpcBridge } from './Ipc';
import { useFacts, useViewFeed } from './react';
import type { FactQuery, FactsState } from './react';

type Listener = (payload: unknown) => void;

const makeFact = (overrides: Partial<FactDto> & { id: string; seq: number }): FactDto => ({
  time: '2026-12-06T00:00:00.000Z',
  type: 'system.ping',
  source: 'system',
  traceId: 'trace-1',
  payload: {},
  ...overrides,
});

let listeners: Listener[] = [];
let requests: unknown[] = [];
let responder: (request: unknown) => unknown = () => ({ facts: [], hasMore: false });
let latest: FactsState | undefined;
let root: Root | undefined;

const raw: RawIpcBridge = {
  invoke: async (_channel: string, request: unknown): Promise<unknown> => {
    requests.push(request);
    return responder(request);
  },
  on: (_event: string, handler: Listener) => {
    listeners.push(handler);
    return () => {
      listeners = listeners.filter((entry) => entry !== handler);
    };
  },
};

const deliver = (payload: unknown): void => {
  for (const handler of [...listeners]) handler(payload);
};

function Host({ query }: { query: FactQuery }): ReactNode {
  latest = useFacts(query);
  return null;
}

const state = (): FactsState => {
  if (latest === undefined) throw new Error('the host has not rendered');
  return latest;
};

const renderHost = async (query: FactQuery): Promise<void> => {
  const container = document.createElement('div');
  document.body.append(container);
  const nextRoot = createRoot(container);
  root = nextRoot;
  await act(async () => {
    nextRoot.render(<Host query={query} />);
  });
};

const renderHostAgain = async (query: FactQuery): Promise<void> => {
  if (root === undefined) throw new Error('the host has no root');
  const currentRoot = root;
  await act(async () => {
    currentRoot.render(<Host query={query} />);
  });
};

beforeEach(() => {
  listeners = [];
  requests = [];
  latest = undefined;
  root = undefined;
  responder = () => ({ facts: [], hasMore: false });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  setIpcClient(createIpcClient(raw));
});

afterEach(() => {
  if (root !== undefined) {
    const currentRoot = root;
    void act(() => currentRoot.unmount());
  }
  vi.unstubAllGlobals();
});

describe('useFacts', () => {
  it('loads the first page and marks the tail', async () => {
    const first = makeFact({ id: 'f1', seq: 1 });
    const second = makeFact({ id: 'f2', seq: 2 });
    responder = () => ({ facts: [first, second], hasMore: false });
    await renderHost({});
    expect(requests).toEqual([{}]);
    expect(state().facts).toEqual([first, second]);
    expect(state().hasMore).toBe(false);
    expect(state().loading).toBe(false);
    expect(state().error).toBeUndefined();
  });

  it('pages from the last seq on loadMore and appends', async () => {
    const first = makeFact({ id: 'f1', seq: 1 });
    const second = makeFact({ id: 'f2', seq: 2 });
    responder = () => ({ facts: [first], hasMore: true });
    await renderHost({});
    responder = () => ({ facts: [second], hasMore: false });
    await act(async () => {
      state().loadMore();
    });
    expect(requests).toEqual([{}, { after: 1 }]);
    expect(state().facts).toEqual([first, second]);
    expect(state().hasMore).toBe(false);
  });

  it('appends a pushed fact that matches the query while at the tail', async () => {
    const first = makeFact({ id: 'f1', seq: 1 });
    const pushed = makeFact({ id: 'f2', seq: 2 });
    responder = () => ({ facts: [first], hasMore: false });
    await renderHost({ types: ['system.*'] });
    await act(async () => {
      deliver({ fact: pushed });
    });
    expect(state().facts).toEqual([first, pushed]);
  });

  it('skips a pushed fact the query would not return', async () => {
    const first = makeFact({ id: 'f1', seq: 1 });
    const other = makeFact({ id: 'f2', seq: 2, type: 'sensor.humidity' });
    responder = () => ({ facts: [first], hasMore: false });
    await renderHost({ types: ['system.ping'] });
    await act(async () => {
      deliver({ fact: other });
    });
    expect(state().facts).toEqual([first]);
  });

  it('skips pushes while more pages remain', async () => {
    const first = makeFact({ id: 'f1', seq: 1 });
    const pushed = makeFact({ id: 'f2', seq: 2 });
    responder = () => ({ facts: [first], hasMore: true });
    await renderHost({});
    await act(async () => {
      deliver({ fact: pushed });
    });
    expect(state().facts).toEqual([first]);
  });

  it('keeps a fact pushed while the last page is in flight', async () => {
    const first = makeFact({ id: 'f1', seq: 1 });
    const pushed = makeFact({ id: 'f2', seq: 2 });
    let answer: (value: unknown) => void = () => {};
    responder = () => new Promise((resolve) => (answer = resolve));
    await renderHost({});
    await act(async () => {
      deliver({ fact: pushed });
      answer({ facts: [first], hasMore: false });
    });
    expect(state().facts).toEqual([first, pushed]);
  });

  it('drops a fact pushed in flight when the page it read already holds it', async () => {
    const first = makeFact({ id: 'f1', seq: 1 });
    let answer: (value: unknown) => void = () => {};
    responder = () => new Promise((resolve) => (answer = resolve));
    await renderHost({});
    await act(async () => {
      deliver({ fact: first });
      answer({ facts: [first], hasMore: false });
    });
    expect(state().facts).toEqual([first]);
  });

  it('surfaces a garbage response as an error state', async () => {
    responder = () => ({ facts: 'nope', hasMore: false });
    await renderHost({});
    expect(state().facts).toEqual([]);
    expect(state().loading).toBe(false);
    expect(state().error).toBeDefined();
  });

  it('refetches when the query changes', async () => {
    const first = makeFact({ id: 'f1', seq: 1 });
    responder = () => ({ facts: [first], hasMore: false });
    await renderHost({});
    const drilled = makeFact({ id: 'f2', seq: 5, traceId: 'trace-9' });
    responder = () => ({ facts: [drilled], hasMore: false });
    await renderHostAgain({ traceId: 'trace-9' });
    expect(requests).toEqual([{}, { traceId: 'trace-9' }]);
    expect(state().facts).toEqual([drilled]);
  });
});

const sessionsSchema = z.array(z.object({ id: z.string() }));
let fed: unknown;

function FeedHost({ feedKey }: { feedKey: string }): ReactNode {
  fed = useViewFeed('anvil.chat-ui', feedKey, sessionsSchema);
  return null;
}

describe('useViewFeed', () => {
  const renderFeedHost = async (feedKey: string): Promise<void> => {
    const container = document.createElement('div');
    document.body.append(container);
    const nextRoot = createRoot(container);
    root = nextRoot;
    await act(async () => {
      nextRoot.render(<FeedHost feedKey={feedKey} />);
    });
  };

  beforeEach(() => {
    fed = 'unset';
  });

  it('reads undefined until its extension feeds the key', async () => {
    await renderFeedHost('sessions');
    expect(fed).toBeUndefined();
  });

  it('returns the latest feed for its own extension and key', async () => {
    await renderFeedHost('sessions');
    await act(async () => {
      deliver({ extensionId: 'anvil.chat-ui', key: 'sessions', data: [{ id: 's-1' }] });
      deliver({ extensionId: 'anvil.chat-ui', key: 'sessions', data: [{ id: 's-2' }] });
    });
    expect(fed).toEqual([{ id: 's-2' }]);
  });

  it('ignores a feed for another extension or another key', async () => {
    await renderFeedHost('sessions');
    await act(async () => {
      deliver({ extensionId: 'acme.other', key: 'sessions', data: [{ id: 'x' }] });
      deliver({ extensionId: 'anvil.chat-ui', key: 'context', data: [{ id: 'y' }] });
    });
    expect(fed).toBeUndefined();
  });
});
