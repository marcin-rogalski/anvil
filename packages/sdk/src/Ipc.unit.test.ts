import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIpcClient, getIpcClient, ipcChannels, setIpcClient } from './Ipc';
import type { RawIpcBridge } from './Ipc';

type Listener = (payload: unknown) => void;

let listeners: { event: string; handler: Listener }[] = [];
let nextResponse: unknown;

const raw: RawIpcBridge = {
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
});

describe('createIpcClient', () => {
  it('returns a response the contract accepts', async () => {
    nextResponse = { facts: [validFact], hasMore: false };
    const client = createIpcClient(raw);
    await expect(client.invoke('facts.list', {})).resolves.toEqual({
      facts: [validFact],
      hasMore: false,
    });
  });

  it('refuses a response the contract rejects', async () => {
    nextResponse = { facts: 'nope', hasMore: false };
    const client = createIpcClient(raw);
    await expect(client.invoke('facts.list', {})).rejects.toThrow();
  });

  it('delivers a validated event payload', () => {
    const seen: unknown[] = [];
    const client = createIpcClient(raw);
    client.on('facts.appended', (payload) => seen.push(payload));
    deliver('facts.appended', { fact: validFact });
    expect(seen).toEqual([{ fact: validFact }]);
  });

  it('stops delivering after unsubscribe', () => {
    const seen: unknown[] = [];
    const client = createIpcClient(raw);
    const off = client.on('facts.appended', (payload) => seen.push(payload));
    off();
    deliver('facts.appended', { fact: validFact });
    expect(seen).toEqual([]);
    expect(listeners).toHaveLength(0);
  });
});

describe('the preferences contract', () => {
  const saveRequest = ipcChannels['preferences.save'].request;

  it('accepts an approval expiry of a year and refuses a minute more', () => {
    expect(saveRequest.safeParse({ changes: { approvalExpiryMinutes: 525_600 } }).success).toBe(
      true,
    );
    expect(saveRequest.safeParse({ changes: { approvalExpiryMinutes: 525_601 } }).success).toBe(
      false,
    );
  });

  const approval = {
    id: 'approval-1',
    subject: { kind: 'operation', operationId: 'app.preferences.save' },
    origin: { kind: 'agent', agentId: 'claude-code' },
    requestedAt: '2026-12-07T07:44:18.204Z',
    expiresAt: '2026-12-08T07:44:18.204Z',
    expiresNever: false,
    status: 'pending',
    traceId: 'trace-1',
  };
  const listResponse = ipcChannels['approvals.list'].response;

  it('lets an approval carry the preference changes it proposes, and only known ones', () => {
    const carrying = { ...approval, preferenceChanges: { theme: 'light' } };
    expect(listResponse.parse({ approvals: [carrying] }).approvals[0]?.preferenceChanges).toEqual({
      theme: 'light',
    });
    expect(listResponse.parse({ approvals: [approval] }).approvals[0]).not.toHaveProperty(
      'preferenceChanges',
    );
    expect(
      listResponse.safeParse({ approvals: [{ ...approval, preferenceChanges: { fontSize: 14 } }] })
        .success,
    ).toBe(false);
  });
});

describe('the ipc client singleton', () => {
  it('throws until a client has been registered', async () => {
    vi.resetModules();
    const fresh = await import('./Ipc');
    expect(() => fresh.getIpcClient()).toThrow('the ipc client has not been registered');
  });

  it('returns the client setIpcClient registered', () => {
    const client = createIpcClient(raw);
    setIpcClient(client);
    expect(getIpcClient()).toBe(client);
  });
});

afterEach(() => {
  vi.resetModules();
});
