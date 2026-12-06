import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SettingsForm } from './SettingsForm';

// Server rendering exercises the first paint only: the schema arrives in an effect.
describe('SettingsForm', () => {
  it('renders the loading state before the schema crosses the bridge', () => {
    const markup = renderToStaticMarkup(
      <SettingsForm extensionId="demo.extension" onSaved={() => undefined} />,
    );
    expect(markup).toContain('aria-label="Loading settings"');
  });
});
