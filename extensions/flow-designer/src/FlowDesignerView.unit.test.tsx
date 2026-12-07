import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FlowDesignerView } from './FlowDesignerView';

// Server rendering exercises the first paint only: the list arrives in an effect, so
// what renders here is the heading, the filters and the loading state — never the canvas.
describe('FlowDesignerView', () => {
  it('renders the heading, the filters, the loading state and the empty canvas', () => {
    const markup = renderToStaticMarkup(<FlowDesignerView />);
    expect(markup).toContain('Flow designer');
    expect(markup).toContain('Search');
    expect(markup).toContain('aria-label="Loading flows"');
    expect(markup).toContain('No flow open');
  });
});
