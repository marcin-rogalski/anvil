// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { setIpcClient, type ApprovalDto, type IpcBridge } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ApprovalsView } from './ApprovalsView';

const preferencesApproval: ApprovalDto = {
  id: 'approval-prefs',
  subject: { kind: 'operation', operationId: 'app.preferences.save' },
  origin: { kind: 'agent', agentId: 'claude-code' },
  requestedAt: '2026-12-07T07:44:18.204Z',
  expiresAt: '2026-12-08T07:44:18.204Z',
  expiresNever: false,
  status: 'pending',
  traceId: 'trace-prefs',
  operationClass: 'gated',
  preferenceChanges: { theme: 'high-contrast', openAtLogin: true, listenerPort: 8080 },
};

const revokeApproval: ApprovalDto = {
  id: 'approval-revoke',
  subject: { kind: 'operation', operationId: 'extension.revoke' },
  origin: { kind: 'agent', agentId: 'claude-code' },
  requestedAt: '2026-12-07T07:44:18.204Z',
  expiresAt: '2026-12-08T07:44:18.204Z',
  expiresNever: false,
  status: 'pending',
  traceId: 'trace-revoke',
  operationClass: 'humanAlways',
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  setIpcClient({
    invoke: async () => ({ approvals: [preferencesApproval, revokeApproval] }),
    on: () => () => {},
  } as unknown as IpcBridge);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

// Server rendering exercises the first paint only: the queue arrives in an effect,
// so what renders here is the heading and the loading state.
describe('ApprovalsView', () => {
  it('renders the approvals heading, the refresh control and the loading state', () => {
    const markup = renderToStaticMarkup(<ApprovalsView />);
    expect(markup).toContain('Approvals');
    expect(markup).toContain('Refresh');
    expect(markup).toContain('aria-label="Loading approvals"');
  });

  it('lists the preference changes beside the proposal, and nothing beside another operation', async () => {
    await act(async () => root.render(<ApprovalsView />));
    const lists = container.querySelectorAll('ul[aria-label="Changes"]');
    expect(lists).toHaveLength(1);
    expect([...(lists[0]?.querySelectorAll('li') ?? [])].map((item) => item.textContent)).toEqual([
      'Theme: High contrast',
      'Open at login: On',
      'Port: 8080',
    ]);
  });

  it('offers the session and always grants beside a gated operation approval', async () => {
    const calls: Array<{ channel: string; request: unknown }> = [];
    setIpcClient({
      invoke: async (channel: string, request: unknown) => {
        calls.push({ channel, request });
        return channel === 'approvals.list'
          ? { approvals: [preferencesApproval] }
          : { status: 'decided' };
      },
      on: () => () => {},
    } as unknown as IpcBridge);
    await act(async () => root.render(<ApprovalsView />));
    const trigger = container.querySelector(
      'button[aria-haspopup="menu"]',
    ) as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    await act(async () => trigger?.click());
    const alwaysItem = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Always approve',
    );
    expect(alwaysItem).toBeDefined();
    await act(async () => alwaysItem?.click());
    expect(calls).toContainEqual({
      channel: 'approvals.decide',
      request: { approvalId: 'approval-prefs', decision: 'approve', grant: 'always' },
    });
  });

  it('offers no grants beside an operation the gate always decides itself', async () => {
    setIpcClient({
      invoke: async () => ({ approvals: [revokeApproval] }),
      on: () => () => {},
    } as unknown as IpcBridge);
    await act(async () => root.render(<ApprovalsView />));
    expect(container.querySelector('button[aria-haspopup="menu"]')).toBeNull();
  });

  it("shows a proposal's changed description in its diff", async () => {
    const flowApproval: ApprovalDto = {
      ...revokeApproval,
      id: 'approval-flow',
      subject: { kind: 'flowRevision', flowId: 'demo.flow', revisionId: 'rev-proposed' },
    };
    const revisionWith = (revisionId: string, description: string) => ({
      status: 'ok',
      revision: {
        flowId: 'demo.flow',
        revisionId,
        status: 'active',
        author: 'human',
        createdAt: '2026-12-08T09:00:00.000Z',
        content: {
          id: 'demo.flow',
          name: 'Demo flow',
          description,
          trigger: { kind: 'manual' },
          nodes: [],
          edges: [],
        },
      },
    });
    const responses: Record<string, (request: { revisionId?: string }) => unknown> = {
      'approvals.list': () => ({ approvals: [flowApproval] }),
      'flows.list': () => ({
        flows: [{ flowId: 'demo.flow', activeRevisionId: 'rev-active' }],
      }),
      'flows.getRevision': ({ revisionId = '' }) =>
        revisionWith(revisionId, revisionId === 'rev-active' ? 'Daily' : 'Weekly'),
    };
    setIpcClient({
      invoke: async (channel: string, request: { revisionId?: string }) =>
        responses[channel]?.(request),
      on: () => () => {},
    } as unknown as IpcBridge);
    await act(async () => root.render(<ApprovalsView />));
    const diffButton = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Diff',
    );
    await act(async () => diffButton?.click());
    expect(document.body.textContent).toContain('Daily → Weekly');
  });
});
