// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { setIpcClient, type IpcBridge } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShellLayout } from './ShellLayout';

vi.mock('./viewRegistry', () => ({
  viewDefinitionFor: (id: string) =>
    ({
      'demo.chat': {
        id: 'demo.chat',
        component: () => <p>chat content</p>,
        sidebar: () => <p>chat threads</p>,
        footer: <span>model ready</span>,
      },
      'demo.notes': { id: 'demo.notes', component: () => <p>notes content</p> },
      'demo.log': { id: 'demo.log', component: () => <p>log panel</p> },
    })[id],
}));

const listing = {
  extensions: [
    {
      extensionId: 'demo.provider',
      directory: '/extensions/demo',
      status: 'approved',
      loaded: true,
      views: [
        { id: 'demo.chat', title: 'Chat', order: 1, region: 'workspace' },
        { id: 'demo.notes', title: 'Notes', order: 2, region: 'workspace' },
        { id: 'demo.log', title: 'Log', order: 3, region: 'inspector' },
      ],
    },
  ],
};

const pendingApproval = {
  id: 'approval-1',
  subject: { kind: 'flowRevision', flowId: 'morning-digest', revisionId: 'rev-1' },
  origin: { kind: 'agent', agentId: 'claude-code' },
  requestedAt: '2026-12-07T07:44:18.204Z',
  expiresAt: '2026-12-08T07:44:18.204Z',
  status: 'pending',
  traceId: 'trace-1',
};

let container: HTMLDivElement;
let root: Root;
let approvals: unknown[];

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  approvals = [];
  setIpcClient({
    invoke: async (channel: string) => (channel === 'approvals.list' ? { approvals } : listing),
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

async function renderShell(onNavigate: (route: string) => void = () => {}): Promise<void> {
  await act(async () => {
    root.render(<ShellLayout settings={false} onNavigate={onNavigate} />);
  });
}

function tab(id: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(`[role="tab"][data-tab-id="${id}"]`);
  if (found === null) throw new Error(`no tab ${id}`);
  return found;
}

describe('ShellLayout', () => {
  it('paints the frame and its loading state before the listing arrives', () => {
    const markup = renderToStaticMarkup(<ShellLayout settings={false} onNavigate={() => {}} />);
    expect(markup).toContain('aria-label="Surfaces"');
    expect(markup).toContain('aria-label="Settings"');
    expect(markup).toContain('aria-label="Loading views"');
  });

  it('shows the settings panel when the route asks for it', () => {
    const markup = renderToStaticMarkup(<ShellLayout settings onNavigate={() => {}} />);
    expect(markup).toContain('aria-label="Loading extensions"');
  });

  it('lands on the first surface with its sidebar, content and footer chips', async () => {
    await renderShell();
    expect(tab('demo.chat').getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('aside')?.textContent).toBe('chat threads');
    expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe('chat content');
    expect(container.querySelector('footer')?.textContent).toBe('model ready');
  });

  it('swaps sidebar and content together, and leaves no gutter for a surface without one', async () => {
    await renderShell();
    await act(async () => tab('demo.notes').click());
    expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe('notes content');
    expect(container.querySelector('aside')).toBeNull();
    expect(container.querySelector('.shell-body')?.getAttribute('data-sidebar')).toBe('none');
    expect(container.querySelector('footer')?.textContent).toBe('');
  });

  it('routes the settings gear and ⌘, to settings', async () => {
    const onNavigate = vi.fn();
    await renderShell(onNavigate);
    await act(async () => tab('settings').click());
    expect(onNavigate).toHaveBeenLastCalledWith('settings');
    onNavigate.mockClear();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ',', metaKey: true }));
    });
    expect(onNavigate).toHaveBeenLastCalledWith('settings');
  });

  it('selects a surface by its ⌘ digit', async () => {
    await renderShell();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', metaKey: true }));
    });
    expect(tab('demo.notes').getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe('notes content');
  });

  it('keeps the inspector closed until asked, then holds the inspector-region views', async () => {
    await renderShell();
    expect(container.querySelector('[data-tab-id="demo.log"]')).toBeNull();
    expect(container.querySelector('aside[aria-label="Inspector"]')).toBeNull();
    const toggle = container.querySelector<HTMLButtonElement>('button[aria-label="Inspector"]');
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    await act(async () => toggle?.click());
    const drawer = container.querySelector('aside[aria-label="Inspector"]');
    expect(drawer?.textContent).toContain('log panel');
    expect(
      [...(drawer?.querySelectorAll('[role="tab"]') ?? [])].map((tab) => tab.textContent),
    ).toEqual(['Log', 'Extensions']);
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
  });

  it('toggles the inspector with ⌥⌘I', async () => {
    await renderShell();
    const press = () =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ˆ', code: 'KeyI', metaKey: true, altKey: true }),
      );
    await act(async () => press());
    expect(container.querySelector('aside[aria-label="Inspector"]')).not.toBeNull();
    await act(async () => press());
    expect(container.querySelector('aside[aria-label="Inspector"]')).toBeNull();
  });

  it('marks a waiting approval in the header and the footer, and nowhere when none waits', async () => {
    await renderShell();
    expect(container.querySelector('button[aria-label$="waiting"]')).toBeNull();
    expect(container.querySelector('.shell-footer-system')?.textContent).toBe('');
    act(() => root.unmount());
    root = createRoot(container);
    approvals = [pendingApproval];
    await renderShell();
    const indicator = container.querySelector('button[aria-label="1 approval is waiting"]');
    expect(indicator?.textContent).toBe('1');
    expect(container.querySelector('.shell-footer-system')?.textContent).toBe(
      '1 waiting for approval',
    );
  });
});
