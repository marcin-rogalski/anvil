// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { FlowListItem } from './canvasLayout';
import { FlowList } from './FlowList';

const FLOWS: readonly FlowListItem[] = [
  { flowId: 'flow-1', name: 'Digest', status: 'active', triggerKind: 'cron' },
  { flowId: 'flow-2', name: 'Echo', status: 'proposed', triggerKind: 'manual' },
];

describe('FlowList', () => {
  it('draws one row per flow with its status, id and trigger', () => {
    const markup = renderToStaticMarkup(
      <FlowList
        flows={FLOWS}
        selectedFlowId={undefined}
        onSelectFlow={() => {}}
        onEditDetails={() => {}}
      />,
    );
    expect(markup.match(/<li class="anvil-list-item"/g)).toHaveLength(2);
    expect(markup).toContain('>Digest<');
    expect(markup).toContain('>Echo<');
    expect(markup).toContain('flow-1');
    expect(markup).toContain('flow-2');
    expect(markup).toContain('>cron<');
    expect(markup).toContain('>manual<');
    expect(markup).toContain('data-tone="success"');
    expect(markup).toContain('data-tone="accent"');
  });

  it('marks the selected row and only it', () => {
    const markup = renderToStaticMarkup(
      <FlowList
        flows={FLOWS}
        selectedFlowId="flow-1"
        onSelectFlow={() => {}}
        onEditDetails={() => {}}
      />,
    );
    expect(markup.match(/data-selected="true"/g)).toHaveLength(1);
    expect(markup.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it('opens the flow on the row and its details on the pencil', async () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const onSelectFlow = vi.fn();
    const onEditDetails = vi.fn();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () =>
      root.render(
        <FlowList
          flows={FLOWS}
          selectedFlowId={undefined}
          onSelectFlow={onSelectFlow}
          onEditDetails={onEditDetails}
        />,
      ),
    );
    const rowButton = container.querySelector<HTMLButtonElement>('button.anvil-list-item-main');
    await act(async () => rowButton?.click());
    expect(onSelectFlow).toHaveBeenCalledWith('flow-1');
    const pencil = container.querySelector('button[aria-label="Edit details of Echo"]');
    await act(async () => pencil?.click());
    expect(onEditDetails).toHaveBeenCalledWith('flow-2');
    act(() => root.unmount());
    container.remove();
  });
});
