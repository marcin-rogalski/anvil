// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DesignerSidePanel } from './DesignerSidePanel';

const PANEL = (isCollapsed: boolean) => (
  <DesignerSidePanel
    isCollapsed={isCollapsed}
    widthPx={320}
    onResize={() => {}}
    onCollapsedChange={() => {}}
    toolbox={<div>toolbox surface</div>}
    inspector={<div>inspector surface</div>}
  />
);

describe('DesignerSidePanel', () => {
  it('draws the panel with both tabs, the resize edge and the toolbox body', () => {
    const markup = renderToStaticMarkup(PANEL(false));
    expect(markup).toContain('aria-label="Designer panel"');
    expect(markup).toContain('width:320px');
    expect(markup).toContain('aria-label="Designer panel sections"');
    expect(markup).toContain('>Toolbox<');
    expect(markup).toContain('>Inspector<');
    expect(markup).toContain('aria-label="Collapse the designer panel"');
    expect(markup).toContain('aria-label="Resize the designer panel"');
    expect(markup).toContain('toolbox surface');
    expect(markup).not.toContain('inspector surface');
  });

  it('collapses to the one button that opens it again', () => {
    const markup = renderToStaticMarkup(PANEL(true));
    expect(markup).toContain('aria-label="Open the designer panel"');
    expect(markup).not.toContain('aria-label="Designer panel"');
    expect(markup).not.toContain('toolbox surface');
  });

  it('switches the body with the tabs and collapses from its button', async () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const onCollapsedChange = vi.fn();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () =>
      root.render(
        <DesignerSidePanel
          isCollapsed={false}
          widthPx={320}
          onResize={() => {}}
          onCollapsedChange={onCollapsedChange}
          toolbox={<div>toolbox surface</div>}
          inspector={<div>inspector surface</div>}
        />,
      ),
    );
    const inspectorTab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find(
      (tab) => tab.textContent === 'Inspector',
    );
    await act(async () => inspectorTab?.click());
    expect(container.textContent).toContain('inspector surface');
    expect(container.textContent).not.toContain('toolbox surface');
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Collapse the designer panel"]')
        ?.click(),
    );
    expect(onCollapsedChange).toHaveBeenCalledWith(true);
    act(() => root.unmount());
    container.remove();
  });
});
