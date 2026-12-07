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
});
