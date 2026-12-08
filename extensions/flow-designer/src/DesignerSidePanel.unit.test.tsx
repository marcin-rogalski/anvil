// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DesignerSidePanel } from './DesignerSidePanel';

const PANEL = (isOpen: boolean) => (
  <DesignerSidePanel
    isOpen={isOpen}
    widthPx={320}
    onResize={() => {}}
    onClose={() => {}}
    toolbox={<div>toolbox surface</div>}
    inspector={<div>inspector surface</div>}
  />
);

describe('DesignerSidePanel', () => {
  it('draws the panel with both tabs, the resize edge and the toolbox body', () => {
    const markup = renderToStaticMarkup(PANEL(true));
    expect(markup).toContain('aria-label="Designer panel"');
    expect(markup).toContain('width:320px');
    expect(markup).toContain('aria-label="Designer panel sections"');
    expect(markup).toContain('>Toolbox<');
    expect(markup).toContain('>Inspector<');
    expect(markup).toContain('aria-label="Close the designer panel"');
    expect(markup).toContain('aria-label="Resize the designer panel"');
    expect(markup).toContain('toolbox surface');
    expect(markup).not.toContain('inspector surface');
  });

  it('draws nothing while closed', () => {
    expect(renderToStaticMarkup(PANEL(false))).toBe('');
  });

  it('switches the body with the tabs and closes from its button', async () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const onClose = vi.fn();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () =>
      root.render(
        <DesignerSidePanel
          isOpen
          widthPx={320}
          onResize={() => {}}
          onClose={onClose}
          toolbox={<div>toolbox surface</div>}
          inspector={<div>inspector surface</div>}
        />,
      ),
    );
    const inspectorTab = [...container.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent === 'Inspector',
    );
    await act(async () => inspectorTab?.click());
    expect(container.textContent).toContain('inspector surface');
    expect(container.textContent).not.toContain('toolbox surface');
    await act(async () =>
      container.querySelector('button[aria-label="Close the designer panel"]')?.click(),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    container.remove();
  });
});
