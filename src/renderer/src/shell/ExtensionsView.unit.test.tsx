import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ExtensionsView } from './ExtensionsView';

// Server rendering exercises the first paint only: the listing arrives in an effect,
// so what renders here is the heading and the loading state.
describe('ExtensionsView', () => {
  it('renders the extensions heading, the refresh control and the loading state', () => {
    const markup = renderToStaticMarkup(<ExtensionsView />);
    expect(markup).toContain('Extensions');
    expect(markup).toContain('Refresh');
    expect(markup).toContain('aria-label="Loading extensions"');
  });
});
