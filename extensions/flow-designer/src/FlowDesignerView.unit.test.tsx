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
  it('opens on the home: the flows, their filters, the loading state and the inspector', () => {
    const markup = renderToStaticMarkup(<FlowDesignerView />);
    expect(markup).toContain('aria-label="All flows"');
    expect(markup).toContain('>Flows<');
    expect(markup).toContain('Search');
    expect(markup).toContain('aria-label="Loading flows"');
    expect(markup).toContain('aria-label="Flow inspector"');
    expect(markup).toContain('No flow selected');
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
    expect(listCalls).toBe(1);
    await append('flow.run.started');
    expect(listCalls).toBe(1);
    await append('flow.saved');
    expect(listCalls).toBe(2);
    act(() => root.unmount());
  });
});
