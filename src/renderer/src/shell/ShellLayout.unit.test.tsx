import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ShellLayout } from './ShellLayout';

// Server rendering exercises the first paint only: the listing arrives in an effect,
// so what renders here is the shell's chrome and its loading state.
describe('ShellLayout', () => {
  it('renders the menu, the settings button and the loading state', () => {
    const markup = renderToStaticMarkup(<ShellLayout />);
    expect(markup).toContain('aria-label="Views"');
    expect(markup).toContain('Settings');
    expect(markup).toContain('aria-label="Loading views"');
  });
});
