// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChatCanvasPage } from './ChatCanvasPage';
import { ChatSurface } from './ChatSurface';

const markup = renderToStaticMarkup(<ChatCanvasPage />);

describe('ChatCanvasPage', () => {
  it('draws the sessions, the stream, the composer and the context plan together', () => {
    expect(markup).toContain('Digest for Tuesday');
    expect(markup).toContain('Why did the webhook drop?');
    expect(markup).toContain('aria-label="Sessions"');
    expect(markup).toContain('aria-label="Conversation"');
    expect(markup).toContain('aria-label="Context"');
  });

  it('folds thinking, calls and compaction into rows, and keeps partials honest', () => {
    expect(markup).toContain('Thought for 8s');
    expect(markup).toContain('context.build');
    expect(markup).toContain('Context compacted');
    expect(markup).toContain('>stopped<');
    expect(markup).toContain('>failed<');
    expect(markup).toContain('the context no longer fit the window');
    expect(markup).toContain('aria-busy="true"');
  });

  it('shows the meter past half the window and the queue under the prompt', () => {
    expect(markup).toContain('>60%<');
    expect(markup).toContain('aria-label="Queued prompts"');
    expect(markup).toContain('Then file a note on the dropped webhook.');
  });

  it('closes the context panel from its own button', async () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<ChatSurface />));
    expect(container.querySelector('[aria-label="Context"]')).not.toBeNull();
    await act(async () =>
      container.querySelector<HTMLElement>('button[aria-label="Close the context panel"]')?.click(),
    );
    expect(container.querySelector('[aria-label="Context"]')).toBeNull();
    act(() => root.unmount());
    container.remove();
  });
});
