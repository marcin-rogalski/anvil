// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { setIpcClient } from '@anvil/sdk';
import type { FactDto, IpcBridge } from '@anvil/sdk';
import { FlowDesignerView } from './FlowDesignerView';

// Server rendering exercises the first paint only: the list arrives in an effect, so
// what renders here is the home with its filters, the loading state and an empty inspector.
describe('FlowDesignerView', () => {
  it('opens on the canvas with the empty state and the floating panel', () => {
    const markup = renderToStaticMarkup(<FlowDesignerView />);
    expect(markup).toContain('No flow selected');
    expect(markup).toContain('aria-label="Designer panel"');
    expect(markup).toContain('>Toolbox<');
    expect(markup).toContain('>Inspector<');
    expect(markup).toContain('No toolbox');
    expect(markup).not.toContain('All flows');
  });

  it('keeps the inspector quiet while no node is selected', async () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const bridge = {
      invoke: async (channel: string) =>
        channel === 'flows.list' ? { flows: [] } : { capabilities: [] },
      on: () => () => {},
    } as unknown as IpcBridge;
    setIpcClient(bridge);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<FlowDesignerView />));
    const inspectorTab = [...container.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent === 'Inspector',
    );
    await act(async () => inspectorTab?.click());
    expect(container.textContent).toContain('Nothing selected');
    expect(container.textContent).not.toContain('Description');
    act(() => root.unmount());
    container.remove();
  });

  it('re-reads the list when a flow changes elsewhere, not when one runs', async () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    let listCalls = 0;
    const handlers: Array<(payload: { fact: FactDto }) => void> = [];
    const bridge = {
      invoke: async (channel: string) => {
        if (channel === 'flows.list') listCalls += 1;
        return channel === 'flows.list' ? { flows: [] } : { capabilities: [] };
      },
      on: (_event: string, handler: (payload: { fact: FactDto }) => void) => {
        handlers.push(handler);
        return () => {};
      },
    } as unknown as IpcBridge;
    setIpcClient(bridge);
    const append = (type: string) =>
      act(async () => {
        const fact: FactDto = {
          id: type,
          seq: 1,
          time: '2026-12-08T00:00:00.000Z',
          type,
          source: 'mcp',
          traceId: 'trace-1',
          payload: {},
        };
        for (const handler of handlers) handler({ fact });
      });

    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<FlowDesignerView />));
    // The canvas and the floating flow list each hold their own copy of the list.
    expect(listCalls).toBe(2);
    await append('flow.run.started');
    expect(listCalls).toBe(2);
    await append('flow.saved');
    expect(listCalls).toBe(4);
    act(() => root.unmount());
  });
});
