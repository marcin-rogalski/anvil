import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Canvas } from './Canvas';

const markup = renderToStaticMarkup(<Canvas initialTheme="dark" />);

const panel = markup.slice(
  markup.indexOf('aria-label="Main surface"'),
  markup.indexOf('aria-label="Surfaces"'),
);

const surfaces = markup.slice(
  markup.indexOf('aria-label="Surfaces"'),
  markup.indexOf('aria-label="Fragments"'),
);

describe('Canvas', () => {
  it('opens the flow designer page with the main surface above the fragment grid', () => {
    expect(markup).toContain('Flow designer');
    expect(markup.indexOf('aria-label="Main surface"')).toBeGreaterThanOrEqual(0);
    expect(markup.indexOf('aria-label="Main surface"')).toBeLessThan(
      markup.indexOf('aria-label="Fragments"'),
    );
  });

  it('offers the chat surface as a second canvas page', () => {
    expect(markup).toContain('>Chat<');
  });

  it('draws every fragment once folded and once open', () => {
    const stateCount = markup.match(/class="design-grid-state"/g)?.length ?? 0;
    const rowCount = markup.match(/class="design-grid-fragment"/g)?.length ?? 0;
    const cellCount = markup.match(/class="design-grid-cell[^"]*"/g)?.length ?? 0;
    expect(stateCount).toBe(2);
    expect(cellCount).toBe(stateCount * rowCount);
  });

  it('floats the list and the panel over the canvas, as the app draws them', () => {
    const sidebar = panel.slice(
      panel.indexOf('class="anvil-floating-panel" data-side="start"'),
      panel.indexOf('class="designer-canvas"'),
    );
    expect(sidebar).toContain('aria-label="Flow list"');
    expect(sidebar).toContain('aria-label="Flows"');
    expect(sidebar).toContain('data-icon="pencil"');
    expect(panel).toContain('aria-label="Designer panel"');
    expect(panel).toContain('aria-label="Resize the designer panel"');
    expect(panel).toContain('aria-label="Collapse the designer panel"');
    expect(panel).not.toContain('All flows');
  });

  it('floats running and saving over the canvas, with no strip above it and no panel switch', () => {
    const toolbar = panel.slice(panel.indexOf('class="dl-canvas-toolbar"'));
    expect(panel).not.toContain('class="dl-editor-header"');
    expect(panel.indexOf('class="anvil-canvas-surface dl-editor has-toolbar"')).toBeGreaterThan(-1);
    expect(panel.indexOf('class="anvil-canvas-surface dl-editor has-toolbar"')).toBeLessThan(
      panel.indexOf('class="dl-canvas-toolbar"'),
    );
    expect(toolbar).toContain('>Run now<');
    expect(toolbar).toContain('>Save<');
    expect(panel).not.toContain('aria-label="Designer panel" aria-pressed');
    expect(panel).not.toContain('>Edit trigger<');
    expect(panel).not.toContain('>History<');
  });

  it('draws what opens over the designer: the details modal, the trace and the proposal', () => {
    expect(surfaces).toContain('role="dialog" aria-label="Flow details"');
    expect(surfaces).toContain('aria-label="Name"');
    expect(surfaces).toContain('aria-label="Trace"');
    expect(surfaces).toContain('>flow.run.completed<');
    expect(surfaces).toContain('aria-label="Proposal review"');
    expect(surfaces).toContain('>Approve<');
    expect(surfaces).toContain('>Review proposal<');
  });

  it('opens the floating panel on the toolbox tab with the inspector beside it', () => {
    expect(panel).toContain('data-tab-id="toolbox" aria-selected="true"');
    expect(panel).toContain('data-tab-id="inspector" aria-selected="false"');
    expect(panel).not.toContain('Flow details');
  });

  it('lists every capability in the toolbox as a node card with a grip, folded where it can fold', () => {
    const items =
      panel.match(/class="dp-item"[\s\S]*?(?=class="dp-item"|class="dp-group|<\/section>)/g) ?? [];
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
