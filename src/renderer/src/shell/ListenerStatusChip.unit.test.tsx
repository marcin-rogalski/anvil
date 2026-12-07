// @vitest-environment jsdom
import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SystemStatusDto } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LISTENING: SystemStatusDto = {
  state: 'listening',
  port: 43117,
  requestedPort: 43117,
  isPortOverridden: false,
  mcpAddress: 'http://127.0.0.1:43117/mcp',
};

let status: SystemStatusDto;
let statusHandlers: ((payload: SystemStatusDto) => void)[];
let container: HTMLDivElement;
let root: Root;
let ListenerStatusChip: ComponentType;
let loadSystemStatus: () => Promise<void>;

async function renderChip(next: Partial<SystemStatusDto> = {}): Promise<void> {
  status = { ...LISTENING, ...next };
  await loadSystemStatus();
  await act(async () => root.render(<ListenerStatusChip />));
}

const chip = (): HTMLElement | null => container.querySelector('.anvil-status-chip');
const chipTexts = (): (string | null)[] =>
  [...container.querySelectorAll('.anvil-status-chip')].map((one) => one.textContent);

beforeEach(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetModules();
  statusHandlers = [];
  const sdk = await import('@anvil/sdk');
  sdk.setIpcClient({
    invoke: async () => status,
    on: (_event: string, handler: (payload: SystemStatusDto) => void) => {
      statusHandlers.push(handler);
      return () => {};
    },
  } as unknown as Parameters<typeof sdk.setIpcClient>[0]);
  ({ ListenerStatusChip } = await import('./ListenerStatusChip'));
  ({ loadSystemStatus } = await import('./systemStatus'));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('ListenerStatusChip', () => {
  it('shows nothing before the status has loaded', async () => {
    await act(async () => root.render(<ListenerStatusChip />));
    expect(chip()).toBeNull();
  });

  it('shows the port and that MCP is ready, as two success chips, while listening on the port asked for', async () => {
    await renderChip();
    expect(chipTexts()).toEqual(['Listening on :43117', 'MCP ready']);
    expect(
      [...container.querySelectorAll('.anvil-status-chip')].map((one) =>
        one.getAttribute('data-tone'),
      ),
    ).toEqual(['success', 'success']);
    expect(container.querySelector('.shell-footer-port')?.textContent).toBe(':43117');
  });

  it('names the bound port for an ephemeral port the environment asked for', async () => {
    await renderChip({ requestedPort: 0, port: 51234, isPortOverridden: true });
    expect(chipTexts()).toEqual(['Listening on :51234', 'MCP ready']);
  });

  it('warns that the asked-for port is in use while listening on another', async () => {
    await renderChip({ requestedPort: 5000 });
    expect(chipTexts()).toEqual(['Port 5000 is in use; listening on 43117']);
    expect(chip()?.getAttribute('data-tone')).toBe('attention');
  });

  it('names the failure, with an alert icon, when the listener is stopped', async () => {
    await renderChip({ state: 'stopped', port: null, mcpAddress: null });
    expect(chipTexts()).toEqual(['Listener stopped: port 43117 is in use']);
    expect(chip()?.getAttribute('data-tone')).toBe('danger');
    expect(chip()?.querySelector('svg')).not.toBeNull();
  });

  it('changes when the core pushes a new status', async () => {
    await renderChip();
    await act(async () => {
      for (const handler of statusHandlers) {
        handler({ ...LISTENING, state: 'stopped', port: null, mcpAddress: null });
      }
    });
    expect(chip()?.textContent).toBe('Listener stopped: port 43117 is in use');
  });

  it('keeps a status pushed while the first read was in flight', async () => {
    status = LISTENING;
    const loading = loadSystemStatus();
    await act(async () => {
      for (const handler of statusHandlers) {
        handler({ ...LISTENING, state: 'stopped', port: null, mcpAddress: null });
      }
      await loading;
      root.render(<ListenerStatusChip />);
    });
    expect(chip()?.textContent).toBe('Listener stopped: port 43117 is in use');
  });
});
