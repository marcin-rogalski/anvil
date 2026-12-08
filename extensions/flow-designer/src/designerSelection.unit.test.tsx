// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import {
  requestListRefresh,
  requestNewFlow,
  selectFlow,
  useListRefreshRequests,
  useNewFlowRequests,
  useSelectedFlowId,
} from './designerSelection';

const seen = { selected: 'unset' as string | undefined, newFlows: -1, refreshes: -1 };

function Probe() {
  seen.selected = useSelectedFlowId();
  seen.newFlows = useNewFlowRequests();
  seen.refreshes = useListRefreshRequests();
  return null;
}

const mountProbe = async (): Promise<() => void> => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Probe />));
  return () => {
    act(() => root.unmount());
    container.remove();
  };
};

describe('designerSelection', () => {
  it('carries the selection from the list to every subscriber', async () => {
    const unmount = await mountProbe();
    expect(seen.selected).toBeUndefined();
    await act(async () => {
      selectFlow('flow-1');
    });
    expect(seen.selected).toBe('flow-1');
    await act(async () => {
      selectFlow(undefined);
    });
    expect(seen.selected).toBeUndefined();
    unmount();
  });

  it('counts the asks the sidebar and the canvas share', async () => {
    const unmount = await mountProbe();
    const newFlowsBefore = seen.newFlows;
    const refreshesBefore = seen.refreshes;
    await act(async () => {
      requestNewFlow();
    });
    expect(seen.newFlows).toBe(newFlowsBefore + 1);
    await act(async () => {
      requestListRefresh();
    });
    expect(seen.refreshes).toBe(refreshesBefore + 1);
    unmount();
  });

  it('drops the selection when a new flow is asked for, so the row cannot reopen over the draft', async () => {
    const unmount = await mountProbe();
    await act(async () => {
      selectFlow('flow-1');
    });
    await act(async () => {
      requestNewFlow();
    });
    expect(seen.selected).toBeUndefined();
    await act(async () => {
      selectFlow('flow-1');
    });
    expect(seen.selected).toBe('flow-1');
    unmount();
  });

  it('leaves no subscriber behind once the view unmounts', async () => {
    const unmount = await mountProbe();
    await act(async () => {
      selectFlow('flow-2');
    });
    expect(seen.selected).toBe('flow-2');
    unmount();
    await act(async () => {
      selectFlow('flow-3');
    });
    expect(seen.selected).toBe('flow-2');
  });
});
