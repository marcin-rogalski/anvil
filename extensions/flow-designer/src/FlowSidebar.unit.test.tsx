// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { setIpcClient } from '@anvil/sdk';
import type { IpcBridge, IpcResponse } from '@anvil/sdk';
import { FlowSidebar } from './FlowSidebar';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];

const summaryOf = (flowId: string, name: string, status: FlowSummary['status']): FlowSummary => ({
  flowId,
  name,
  status,
  triggerKind: 'manual',
  headRevisionId: `rev-${flowId}`,
});

const mountSidebar = async (
  list: () => { flows: FlowSummary[] },
): Promise<{
  container: HTMLDivElement;
  unmount: () => void;
  listCalls: () => number;
}> => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  let calls = 0;
  const bridge = {
    invoke: async (channel: string) => {
      if (channel === 'flows.list') {
        calls += 1;
        return list();
      }
      return {};
    },
    on: () => () => {},
  } as unknown as IpcBridge;
  setIpcClient(bridge);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<FlowSidebar />));
  return {
    container,
    listCalls: () => calls,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
};

describe('FlowSidebar', () => {
  it('shows the empty state until a flow exists', async () => {
    const { container, unmount } = await mountSidebar(() => ({ flows: [] }));
    expect(container.textContent).toContain('No flows yet');
    unmount();
  });

  it('shows the error state when the list cannot be read', async () => {
    const bridge = {
      invoke: async (channel: string) => {
        if (channel === 'flows.list') throw new Error('the database is closed');
        return {};
      },
      on: () => () => {},
    } as unknown as IpcBridge;
    setIpcClient(bridge);
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<FlowSidebar />));
    expect(container.textContent).toContain('The flow list could not be read');
    expect(container.textContent).toContain('the database is closed');
    act(() => root.unmount());
    container.remove();
  });

  it('draws a row per flow and opens the details modal from its pencil', async () => {
    const { container, unmount } = await mountSidebar(() => ({
      flows: [summaryOf('flow-1', 'Digest', 'active'), summaryOf('flow-2', 'Echo', 'proposed')],
    }));
    expect(container.querySelectorAll('.anvil-list-item')).toHaveLength(2);
    expect(container.textContent).toContain('Digest');
    expect(container.textContent).toContain('Echo');
    const pencil = container.querySelector('button[aria-label="Edit details of Echo"]');
    await act(async () => pencil?.click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.querySelector('.anvil-dialog-title')?.textContent).toBe('Flow details');
    unmount();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('narrows the rows by search and says so when nothing matches', async () => {
    const { container, unmount } = await mountSidebar(() => ({
      flows: [summaryOf('flow-1', 'Digest', 'active'), summaryOf('flow-2', 'Echo', 'proposed')],
    }));
    const search = container.querySelector<HTMLInputElement>('input[type="search"]');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setValue?.call(search, 'Echo');
      search?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelectorAll('.anvil-list-item')).toHaveLength(1);
    expect(container.textContent).toContain('Echo');
    await act(async () => {
      setValue?.call(search, 'nothing');
      search?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('No flows match');
    unmount();
  });

  it('reads the list again on Refresh', async () => {
    const { container, listCalls, unmount } = await mountSidebar(() => ({
      flows: [summaryOf('flow-1', 'Digest', 'active')],
    }));
    expect(listCalls()).toBe(1);
    const refresh = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Refresh',
    );
    await act(async () => refresh?.click());
    expect(listCalls()).toBe(2);
    unmount();
  });
});
