// @vitest-environment jsdom
import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AppPreferencesDto, SystemStatusDto } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DEFAULTS: AppPreferencesDto = {
  theme: 'dark',
  openOnSurfaceId: null,
  keepRunningWithWindowsClosed: true,
  openAtLogin: false,
  startMinimized: false,
  showApprovalPrompt: true,
  approvalExpiryMinutes: 60,
  alwaysApprovedOperationIds: [],
  listenerPort: 43117,
};

const LISTENING: SystemStatusDto = {
  state: 'listening',
  port: 43117,
  requestedPort: 43117,
  isPortOverridden: false,
  mcpAddress: 'http://127.0.0.1:43117/mcp',
};

let stored: AppPreferencesDto;
let status: SystemStatusDto;
let saves: unknown[];
let saveResult: 'saved' | 'rejected';
let statusHandlers: ((payload: SystemStatusDto) => void)[];
let container: HTMLDivElement;
let root: Root;
let ListenerSettings: ComponentType;

async function renderSettings(next: Partial<SystemStatusDto> = {}): Promise<void> {
  status = { ...LISTENING, ...next };
  const appPreferences = await import('./appPreferences');
  const systemStatus = await import('./systemStatus');
  await appPreferences.loadAppPreferences();
  await systemStatus.loadSystemStatus();
  await act(async () => root.render(<ListenerSettings />));
}

// The stores are module state shared by every reader, so each test starts afresh.
beforeEach(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetModules();
  stored = { ...DEFAULTS };
  saves = [];
  saveResult = 'saved';
  statusHandlers = [];
  const sdk = await import('@anvil/sdk');
  sdk.setIpcClient({
    invoke: async (channel: string, request: { changes?: Partial<AppPreferencesDto> }) => {
      if (channel === 'preferences.get') return { preferences: stored };
      if (channel === 'system.status') return status;
      if (channel === 'preferences.save') {
        saves.push(request.changes);
        if (saveResult === 'rejected') return { status: 'rejected', reason: 'invalidPreferences' };
        stored = { ...stored, ...request.changes };
        return { status: 'saved', preferences: stored };
      }
      return {};
    },
    on: (event: string, handler: (payload: SystemStatusDto) => void) => {
      if (event === 'system.statusChanged') statusHandlers.push(handler);
      return () => {};
    },
  } as unknown as Parameters<typeof sdk.setIpcClient>[0]);
  ({ ListenerSettings } = await import('./ListenerSettings'));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const field = (label: string): HTMLInputElement => {
  const found = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (found === null) throw new Error(`no field ${label}`);
  return found;
};

const copyButton = (): HTMLButtonElement => {
  const found = container.querySelector<HTMLButtonElement>(
    'button[aria-label="Copy the MCP address"]',
  );
  if (found === null) throw new Error('no copy button');
  return found;
};

const alerts = (): string[] =>
  [...container.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent ?? '');

async function type(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setValue?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const pressEnter = (input: HTMLInputElement): Promise<void> =>
  act(async () => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });

const leave = (input: HTMLInputElement): Promise<void> =>
  act(async () => {
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });

describe('ListenerSettings', () => {
  it('shows the port and the address the listener serves', async () => {
    await renderSettings();
    expect(field('Port').value).toBe('43117');
    expect(field('MCP address').value).toBe('http://127.0.0.1:43117/mcp');
    expect(field('MCP address').readOnly).toBe(true);
    expect(alerts()).toEqual([]);
  });

  it('saves the port on Enter, not while typing', async () => {
    await renderSettings();
    await type(field('Port'), '5');
    await type(field('Port'), '50');
    await type(field('Port'), '5000');
    expect(saves).toEqual([]);
    await pressEnter(field('Port'));
    expect(saves).toEqual([{ listenerPort: 5000 }]);
    expect(field('Port').value).toBe('5000');
  });

  it('saves the port when the field loses focus, once', async () => {
    await renderSettings();
    await type(field('Port'), '40123');
    await leave(field('Port'));
    await leave(field('Port'));
    expect(saves).toEqual([{ listenerPort: 40123 }]);
  });

  it('does not save a port it already has', async () => {
    await renderSettings();
    await type(field('Port'), '43117');
    await pressEnter(field('Port'));
    expect(saves).toEqual([]);
  });

  it.each([
    ['stopped', { state: 'stopped', port: null, requestedPort: 5000, mcpAddress: null }],
    ['listening on another port', { port: 43117, requestedPort: 5000 }],
  ] as const)(
    'saves the stored port again when the listener is %s, so a freed port can be retried',
    async (_name, next) => {
      stored = { ...DEFAULTS, listenerPort: 5000 };
      await renderSettings(next);
      await type(field('Port'), '500');
      await type(field('Port'), '5000');
      await pressEnter(field('Port'));
      expect(saves).toEqual([{ listenerPort: 5000 }]);
    },
  );

  it.each(['0', '65536', '80.5', 'abc', ''])(
    'refuses %j with an inline error and saves nothing',
    async (value) => {
      await renderSettings();
      await type(field('Port'), value);
      await pressEnter(field('Port'));
      expect(alerts()).toEqual(['A port is a whole number from 1 to 65535.']);
      expect(saves).toEqual([]);
      await type(field('Port'), '8080');
      expect(alerts()).toEqual([]);
    },
  );

  it('accepts the ends of the range', async () => {
    await renderSettings();
    await type(field('Port'), '1');
    await pressEnter(field('Port'));
    await type(field('Port'), '65535');
    await pressEnter(field('Port'));
    expect(saves).toEqual([{ listenerPort: 1 }, { listenerPort: 65535 }]);
  });

  it('shows an alert when the core does not save the port', async () => {
    await renderSettings();
    saveResult = 'rejected';
    await type(field('Port'), '8080');
    await pressEnter(field('Port'));
    expect(alerts()).toEqual(['The port was not saved.']);
    expect(field('Port').value).toBe('43117');
  });

  it('disables the port and names the variable while the environment sets it', async () => {
    await renderSettings({ isPortOverridden: true, requestedPort: 5555, port: 5555 });
    expect(field('Port').disabled).toBe(true);
    expect(field('Port').value).toBe('5555');
    expect(container.textContent).toContain('ANVIL_WEBHOOK_PORT sets the port while it is set.');
    expect(container.textContent).not.toContain('Changing it restarts the listener.');
  });

  it('says the listener stays on the old port when the asked-for one is busy', async () => {
    await renderSettings({ requestedPort: 5000, port: 43117 });
    expect(alerts()).toEqual(['Port 5000 is in use. The listener stays on 43117.']);
  });

  it('says the listener is stopped, and shows no address, when nothing could be bound', async () => {
    await renderSettings({ state: 'stopped', port: null, mcpAddress: null });
    expect(alerts()).toEqual(['Port 43117 is in use. The listener is stopped.']);
    expect(field('MCP address').value).toBe('Not listening');
    expect(copyButton().disabled).toBe(true);
  });

  it('follows a status change pushed by the core', async () => {
    await renderSettings();
    await act(async () => {
      for (const handler of statusHandlers) {
        handler({
          ...LISTENING,
          port: 5000,
          requestedPort: 5000,
          mcpAddress: 'http://127.0.0.1:5000/mcp',
        });
      }
    });
    expect(field('MCP address').value).toBe('http://127.0.0.1:5000/mcp');
    expect(alerts()).toEqual([]);
  });

  describe('copying the address', () => {
    let writeText: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      writeText = vi.fn(async () => {});
      vi.stubGlobal('navigator', { clipboard: { writeText } });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('writes the address to the clipboard and says Copied', async () => {
      await renderSettings();
      expect(container.querySelector('[role="status"]')).toBeNull();
      await act(async () => copyButton().click());
      expect(writeText).toHaveBeenCalledWith('http://127.0.0.1:43117/mcp');
      expect(container.querySelector('[role="status"]')?.textContent).toBe('Copied');
    });

    it('drops Copied after a moment', async () => {
      await renderSettings();
      vi.useFakeTimers();
      await act(async () => copyButton().click());
      expect(container.querySelector('[role="status"]')).not.toBeNull();
      await act(async () => vi.advanceTimersByTime(2500));
      expect(container.querySelector('[role="status"]')).toBeNull();
    });

    it('says so when the clipboard refuses', async () => {
      writeText.mockRejectedValueOnce(new Error('denied'));
      await renderSettings();
      await act(async () => copyButton().click());
      expect(alerts()).toEqual(['The address was not copied.']);
      expect(container.querySelector('[role="status"]')).toBeNull();
    });
  });
});
