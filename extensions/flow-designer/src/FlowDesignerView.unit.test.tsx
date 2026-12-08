import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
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
});
