import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ApprovalsView } from './ApprovalsView';

// Server rendering exercises the first paint only: the queue arrives in an effect,
// so what renders here is the heading and the loading state.
describe('ApprovalsView', () => {
  it('renders the approvals heading, the refresh control and the loading state', () => {
    const markup = renderToStaticMarkup(<ApprovalsView />);
    expect(markup).toContain('Approvals');
    expect(markup).toContain('Refresh');
    expect(markup).toContain('aria-label="Loading approvals"');
  });
});
