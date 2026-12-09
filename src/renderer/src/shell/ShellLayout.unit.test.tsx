// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { setIpcClient, type IpcBridge } from '@anvil/sdk';
import { Dialog } from '@anvil/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAppPreferences } from './appPreferences';
import { ShellLayout } from './ShellLayout';
import { findSettingsSectionIdFromRoute } from './settingsSections';
import { loadSystemStatus } from './systemStatus';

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
      'demo.canvas': { id: 'demo.canvas', component: () => <p>canvas panel</p> },
    })[id],
}));

const listing = {
  extensions: [
    {
      extensionId: 'demo.provider',
      directory: '/extensions/demo',
      status: 'approved',
      loaded: true,
      enabled: true,
      isFirstParty: true,
      views: [
        { id: 'demo.chat', title: 'Chat', order: 1, region: 'workspace' },
        { id: 'demo.notes', title: 'Notes', order: 2, region: 'workspace' },
        { id: 'demo.log', title: 'Log', order: 3, region: 'inspector', icon: 'log' },
        { id: 'demo.canvas', title: 'Canvas', order: 4, region: 'inspector' },
      ],
    },
  ],
};

let listingOverride: unknown;

const pendingApproval = {
  id: 'approval-1',
  subject: { kind: 'flowRevision', flowId: 'morning-digest', revisionId: 'rev-1' },
  origin: { kind: 'agent', agentId: 'claude-code' },
  requestedAt: '2026-12-07T07:44:18.204Z',
  expiresAt: '2026-12-08T07:44:18.204Z',
  expiresNever: false,
  status: 'pending',
  traceId: 'trace-1',
};

let container: HTMLDivElement;
let root: Root;
let approvals: unknown[];
let showApprovalPrompt: boolean;
let openOnSurfaceId: string | null;
let factHandlers: ((payload: unknown) => void)[];
let systemStatus: unknown;

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  approvals = [];
  showApprovalPrompt = true;
  openOnSurfaceId = null;
  localStorage.clear();
  factHandlers = [];
  listingOverride = undefined;
  setIpcClient({
    invoke: async (channel: string) => {
      if (channel === 'approvals.list') return { approvals };
      if (channel === 'system.status') return systemStatus;
      if (channel === 'preferences.get')
        return { preferences: { showApprovalPrompt, openOnSurfaceId } };
      return listingOverride ?? listing;
    },
    on: (_event: string, handler: (payload: unknown) => void) => {
      factHandlers.push(handler);
      return () => {};
    },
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
    root.render(<ShellLayout settingsSectionId={undefined} onNavigate={onNavigate} />);
  });
}

function tab(id: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(`[role="tab"][data-tab-id="${id}"]`);
  if (found === null) throw new Error(`no tab ${id}`);
  return found;
}

describe('ShellLayout', () => {
  it('paints the frame and its loading state before the listing arrives', () => {
    const markup = renderToStaticMarkup(
      <ShellLayout settingsSectionId={undefined} onNavigate={() => {}} />,
    );
    expect(markup).toContain('aria-label="Surfaces"');
    expect(markup).toContain('aria-label="Settings"');
    expect(markup).toContain('aria-label="Loading views"');
  });

  it('shows the section the route names, with the settings sections in the sidebar', async () => {
    const onNavigate = vi.fn();
    await act(async () => {
      root.render(
        <ShellLayout
          settingsSectionId={findSettingsSectionIdFromRoute('settings/extensions')}
          onNavigate={onNavigate}
        />,
      );
    });
    expect(tab('settings').getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('h1')?.textContent).toBe('Extensions');
    expect(container.querySelector('.anvil-expandable-row-title')?.textContent).toBe(
      'demo.provider',
    );
    const sidebar = container.querySelector('aside[aria-label="Settings sidebar"]');
    const items = [...(sidebar?.querySelectorAll('.anvil-sidebar-item') ?? [])];
    expect(items.map((item) => item.textContent)).toEqual([
      'General',
      'Appearance',
      'Listener and MCP',
      'Extensions',
    ]);
    expect(items[3]?.getAttribute('aria-current')).toBe('true');
    await act(async () => (items[1] as HTMLButtonElement).click());
    expect(onNavigate).toHaveBeenLastCalledWith('settings/appearance');
  });

  it('divides the app sections from the contributed ones in the sidebar', async () => {
    listingOverride = {
      extensions: [
        {
          ...listing.extensions[0],
          settings: [{ id: 'demo.chat.settings', title: 'Chat settings', order: 1 }],
        },
      ],
    };
    await act(async () => {
      root.render(<ShellLayout settingsSectionId="general" onNavigate={vi.fn()} />);
    });
    const sidebar = container.querySelector('aside[aria-label="Settings sidebar"]');
    const children = [...(sidebar?.querySelectorAll('.anvil-sidebar-list > *') ?? [])];
    const dividerIndex = children.findIndex((node) =>
      node.classList.contains('anvil-sidebar-divider'),
    );
    expect(dividerIndex).toBe(4);
  });

  it('lands a section nothing holds on the first app section', async () => {
    await act(async () => {
      root.render(<ShellLayout settingsSectionId="settings/retired" onNavigate={vi.fn()} />);
    });
    expect(container.querySelector('h1')?.textContent).toBe('General');
  });

  it('waits for the listing when the route names a contributed section', () => {
    const markup = renderToStaticMarkup(
      <ShellLayout settingsSectionId="anvil.approvals.settings" onNavigate={() => {}} />,
    );
    expect(markup).toContain('Loading settings sections');
  });

  it('keeps Extensions current on the extensions section route', async () => {
    await act(async () => {
      root.render(
        <ShellLayout
          settingsSectionId={findSettingsSectionIdFromRoute('settings/extensions')}
          onNavigate={vi.fn()}
        />,
      );
    });
    expect(container.querySelector('h1')?.textContent).toBe('Extensions');
    expect(
      container.querySelector('aside[aria-label="Settings sidebar"] [aria-current="true"]')
        ?.textContent,
    ).toBe('Extensions');
  });

  it('lands on the first surface with its sidebar, content and footer chips', async () => {
    await renderShell();
    expect(tab('demo.chat').getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('aside')?.textContent).toBe('chat threads');
    expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe('chat content');
    expect(container.querySelector('footer')?.textContent).toBe('model ready');
  });

  it('opens on the surface preferences name, over the last one shown', async () => {
    openOnSurfaceId = 'demo.notes';
    localStorage.setItem('anvil.lastSurfaceId', 'demo.chat');
    await loadAppPreferences();
    await renderShell();
    expect(tab('demo.notes').getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe('notes content');
  });

  it('opens on the last surface shown when preferences name none', async () => {
    localStorage.setItem('anvil.lastSurfaceId', 'demo.notes');
    await loadAppPreferences();
    await renderShell();
    expect(tab('demo.notes').getAttribute('aria-selected')).toBe('true');
  });

  it('opens on the last surface when the preferred one is not listed', async () => {
    openOnSurfaceId = 'gone.surface';
    localStorage.setItem('anvil.lastSurfaceId', 'demo.notes');
    await loadAppPreferences();
    await renderShell();
    expect(tab('demo.notes').getAttribute('aria-selected')).toBe('true');
  });

  it('opens on the first surface when neither the preferred nor the last one is listed', async () => {
    openOnSurfaceId = 'gone.surface';
    localStorage.setItem('anvil.lastSurfaceId', 'gone.too');
    await loadAppPreferences();
    await renderShell();
    expect(tab('demo.chat').getAttribute('aria-selected')).toBe('true');
  });

  it('remembers the surface shown, and not the settings page', async () => {
    await renderShell();
    await act(async () => tab('demo.notes').click());
    expect(localStorage.getItem('anvil.lastSurfaceId')).toBe('demo.notes');
    await act(async () => tab('settings').click());
    expect(localStorage.getItem('anvil.lastSurfaceId')).toBe('demo.notes');
  });

  it('does not move the opening surface when the preference changes after mount', async () => {
    await loadAppPreferences();
    await renderShell();
    expect(tab('demo.chat').getAttribute('aria-selected')).toBe('true');
    openOnSurfaceId = 'demo.notes';
    await act(async () => loadAppPreferences());
    expect(tab('demo.chat').getAttribute('aria-selected')).toBe('true');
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
    ).toEqual(['Log', 'Canvas', 'Extensions']);
    expect(drawer?.querySelector('[data-tab-id="demo.log"] svg[data-icon="log"]')).not.toBeNull();
    expect(drawer?.querySelector('[data-tab-id="demo.canvas"] svg')).toBeNull();
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
  });

  it('folds the inspector on a press outside it, but not in the title bar, the sheet or a dialog', async () => {
    await renderShell();
    const press = (target: Element | null) =>
      act(async () => {
        target?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      });
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Inspector"]')?.click(),
    );
    await press(container.querySelector('.shell-title'));
    await press(container.querySelector('aside[aria-label="Inspector"] [role="tabpanel"]'));
    const dialogRoot = createRoot(document.createElement('div'));
    await act(async () =>
      dialogRoot.render(
        <Dialog open title="A fact" onClose={() => {}}>
          <p>details</p>
        </Dialog>,
      ),
    );
    await press(document.querySelector('[role="dialog"]')?.parentElement ?? null);
    act(() => dialogRoot.unmount());
    expect(container.querySelector('aside[aria-label="Inspector"]')).not.toBeNull();
    await press(container.querySelector('.shell-view'));
    expect(container.querySelector('aside[aria-label="Inspector"]')).toBeNull();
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

  it('raises the prompt when an approval fact arrives while the window is open', async () => {
    await renderShell();
    expect(container.querySelector('.anvil-notice')).toBeNull();
    approvals = [pendingApproval];
    await act(async () => {
      for (const handler of factHandlers) {
        handler({ fact: { type: 'approval.pending', payload: { approvalId: 'approval-1' } } });
      }
    });
    expect(container.querySelector('.anvil-notice')?.textContent).toContain('claude-code');
    expect(container.querySelector('button[aria-label="1 approval is waiting"]')).not.toBeNull();
  });

  it('hides the prompt notice when the preference is off, and keeps the shield and the footer chip', async () => {
    approvals = [pendingApproval];
    showApprovalPrompt = false;
    await loadAppPreferences();
    try {
      await renderShell();
      expect(container.querySelector('.anvil-notice')).toBeNull();
      expect(container.querySelector('button[aria-label="1 approval is waiting"]')).not.toBeNull();
      expect(container.querySelector('.shell-footer-system')?.textContent).toBe(
        '1 waiting for approval',
      );
      await act(async () =>
        container.querySelector<HTMLButtonElement>('[aria-label="1 approval is waiting"]')?.click(),
      );
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
        'Save the flow “morning-digest”?',
      );
    } finally {
      showApprovalPrompt = true;
      await loadAppPreferences();
    }
  });

  it('leaves the frame alone while a modal dialog holds the keyboard', async () => {
    await renderShell();
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    document.body.append(modal);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', metaKey: true }));
    });
    modal.remove();
    expect(tab('demo.chat').getAttribute('aria-selected')).toBe('true');
  });

  it('keeps the content a main landmark, labelled as the active tab panel inside it', async () => {
    await renderShell();
    const main = container.querySelector('main');
    expect(main?.hasAttribute('role')).toBe(false);
    expect(main?.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(
      'surface-tab-demo.chat',
    );
  });

  it('labels the inspector panel with the inspector tab it shows', async () => {
    await renderShell();
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Inspector"]')?.click(),
    );
    const panel = container.querySelector('aside[aria-label="Inspector"] [role="tabpanel"]');
    const labelId = panel?.getAttribute('aria-labelledby') ?? '';
    expect(document.getElementById(labelId)?.textContent).toBe('Log');
    expect(panel?.textContent).toBe('log panel');
  });

  // Last: the status is module state, so every footer test after it would carry the chip.
  it('puts the listener chip on the footer beside the approval chip once the status loads', async () => {
    approvals = [pendingApproval];
    systemStatus = {
      state: 'stopped',
      port: null,
      requestedPort: 43117,
      isPortOverridden: false,
      mcpAddress: null,
    };
    await loadSystemStatus();
    await renderShell();
    expect(container.querySelector('.shell-footer-system')?.textContent).toBe(
      '1 waiting for approvalListener stopped: port 43117 is in use',
    );
  });

  it('orders the footer chips as the mock does: approvals, the listening port, then MCP', async () => {
    approvals = [pendingApproval];
    systemStatus = {
      state: 'listening',
      port: 43117,
      requestedPort: 43117,
      isPortOverridden: false,
      mcpAddress: 'http://127.0.0.1:43117/mcp',
    };
    await loadSystemStatus();
    await renderShell();
    expect(
      [...container.querySelectorAll('.shell-footer-system .anvil-status-chip')].map(
        (chip) => chip.textContent,
      ),
    ).toEqual(['1 waiting for approval', 'Listening on :43117', 'MCP ready']);
  });
});
