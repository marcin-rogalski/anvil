import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChatView } from './ChatView';

// Server rendering exercises the first paint only: the model list, the thread and the
// turn arrive in effects, so what renders here is the header, the loading states and the
// composer — never a message.
describe('ChatView', () => {
  it('renders the header, the loading states and the composer', () => {
    const markup = renderToStaticMarkup(<ChatView />);

    expect(markup).toContain('Chat');
    expect(markup).toContain('Model');
    expect(markup).toContain('Loading models…');
    expect(markup).toContain('aria-label="Loading messages"');
    expect(markup).toContain('Write a message…');
    expect(markup).toContain('Send');
    expect(markup).toContain('disabled');
  });
});
