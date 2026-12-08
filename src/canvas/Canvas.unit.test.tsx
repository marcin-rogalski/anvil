import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Canvas } from './Canvas';

const markup = renderToStaticMarkup(<Canvas initialTheme="dark" />);

const panel = markup.slice(
  markup.indexOf('aria-label="Main surface"'),
  markup.indexOf('aria-label="Fragments"'),
);

describe('Canvas', () => {
  it('opens the flow designer page with the full panel above the fragment grid', () => {
    expect(markup).toContain('Flow designer');
    expect(markup.indexOf('aria-label="Main surface"')).toBeGreaterThanOrEqual(0);
    expect(markup.indexOf('aria-label="Main surface"')).toBeLessThan(
      markup.indexOf('aria-label="Fragments"'),
    );
  });

  it('draws every fragment once folded and once open', () => {
    const stateCount = markup.match(/class="design-grid-state"/g)?.length ?? 0;
    const rowCount = markup.match(/class="design-grid-fragment"/g)?.length ?? 0;
    const cellCount = markup.match(/class="design-grid-cell[^"]*"/g)?.length ?? 0;
    expect(stateCount).toBe(2);
    expect(cellCount).toBe(stateCount * rowCount);
  });

  it('opens the panel on the editor, with a way back to every flow', () => {
    expect(panel.match(/class="designer-canvas-frame is-interactive"/g)).toHaveLength(1);
    expect(panel).toContain('aria-label="All flows"');
  });

  it('keeps the editor header to the flow name, running, saving and the inspector switch', () => {
    const header = panel.slice(
      panel.indexOf('class="dl-editor-header"'),
      panel.indexOf('class="dl-editor-body"'),
    );
    expect(header).toContain('>Morning digest<');
    expect(header).not.toContain('>active<');
    expect(panel).toContain('>Run now<');
    expect(panel).toContain('aria-label="Flow inspector" aria-pressed="true"');
    expect(panel).not.toContain('>Edit trigger<');
    expect(panel).not.toContain('>History<');
  });

  it('gives both columns a resize handle and the inspector a close button', () => {
    expect(panel).toContain('aria-label="Resize the toolbox"');
    expect(panel).toContain('aria-label="Resize the flow inspector"');
    expect(panel).toContain('aria-label="Close the flow inspector"');
  });

  it('leaves the flow details out of the editor inspector while no node is selected', () => {
    const inspector = panel.slice(panel.indexOf('class="dl-inspector-column"'));
    expect(inspector).toContain('Nothing selected');
    expect(inspector).not.toContain('Description');
  });

  it('lists every capability in the toolbox as a node card with a grip, folded where it can fold', () => {
    const items =
      panel.match(
        /class="dp-item"[\s\S]*?(?=class="dp-item"|class="dp-group|class="dl-resize-handle)/g,
      ) ?? [];
    expect(items).toHaveLength(5);
    for (const item of items) {
      expect(item).toContain('class="dv-card ');
      expect(item).toContain('data-icon="grip"');
      expect(item.includes('dv-fields-toggle')).toBe(item.includes('inert=""'));
    }
    const fetch = items.find((item) => item.includes('>web.fetch<'));
    expect(fetch).toContain('aria-expanded="false"');
  });
});
