// @vitest-environment jsdom
import { act } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { ChatCanvasPage, ChatSurfaceSample } from './ChatCanvasPage';

const markup = renderToStaticMarkup(<ChatCanvasPage />);

let cleanup: (() => void) | undefined;

async function mount(element: ReactElement): Promise<HTMLElement> {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(element));
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  return container;
}

async function click(container: HTMLElement, selector: string): Promise<void> {
  const target = container.querySelector<HTMLElement>(selector);
  expect(target).not.toBeNull();
  await act(async () => target?.click());
}

afterEach(() => cleanup?.());

describe('ChatCanvasPage', () => {
  it('draws the conversation with sessions and the context plan floating over it', () => {
    expect(markup).toContain('aria-label="Conversation"');
    expect(markup).toContain('aria-label="Sessions"');
    expect(markup).toContain('aria-label="Context"');
    expect(markup).toContain('Digest for Tuesday');
  });

  it('folds the work between a prompt and its reply into one row', () => {
    expect(markup).toContain('Worked 9s · thought, 2 calls');
    expect(markup).toContain('Working · context.build');
    expect(markup).toContain('Context compacted · 6 turns summarised');
  });

  it('keeps a partial reply with the reason it ended', () => {
    expect(markup).toContain('Stopped by you');
    expect(markup).toContain('the context no longer fit the window');
    expect(markup).toContain('>Retry<');
    expect(markup).toContain('aria-busy="true"');
  });

  it('shows the meter past half the window and the queue above the prompt', () => {
    expect(markup).toContain('>60%<');
    expect(markup).toContain('aria-label="Queued prompts"');
    expect(markup).toContain('Then file a note on the dropped webhook.');
  });

  it('lists pinned sessions first, then the rest under their day', () => {
    const groups = [...markup.matchAll(/<h4 class="anvil-list-heading">([^<]+)</g)]
      .slice(0, 3)
      .map((match) => match[1]);
    expect(groups).toEqual(['Pinned', 'Today', 'Yesterday']);
    expect(markup).toContain('aria-label="Needs input"');
  });

  it('opens the folded work on click', async () => {
    const container = await mount(<ChatSurfaceSample />);
    expect(container.textContent).not.toContain('flows.run daily-digest');
    await click(container, 'button[aria-expanded="false"].cv-activity-toggle');
    expect(container.textContent).toContain('flows.run daily-digest');
  });

  it('collapses the context panel to its button and opens it again', async () => {
    const container = await mount(<ChatSurfaceSample />);
    await click(container, 'button[aria-label="Collapse the context panel"]');
    expect(container.querySelector('[aria-label="Context"]')).toBeNull();
    await click(container, 'button[aria-label="Open the context panel"]');
    expect(container.querySelector('[aria-label="Context"]')).not.toBeNull();
  });

  it('moves a session into Pinned and back to its day', async () => {
    const container = await mount(<ChatSurfaceSample />);
    const groupOf = (title: string) =>
      [...container.querySelectorAll('.anvil-list-item')]
        .find((row) => row.textContent === title)
        ?.closest('section')
        ?.getAttribute('aria-label');
    expect(groupOf('Draft a cron for the backup')).toBe('Yesterday');
    await click(container, 'button[aria-label="Pin Draft a cron for the backup"]');
    expect(groupOf('Draft a cron for the backup')).toBe('Pinned');
    await click(container, 'button[aria-label="Unpin Draft a cron for the backup"]');
    expect(groupOf('Draft a cron for the backup')).toBe('Yesterday');
  });

  it('drops the Pinned group once nothing is pinned', async () => {
    const container = await mount(<ChatSurfaceSample />);
    await click(container, 'button[aria-label="Unpin What does context.build trim first?"]');
    expect(container.querySelector('section[aria-label="Pinned"]')).toBeNull();
    expect(container.querySelector('section[aria-label="Earlier"]')).not.toBeNull();
  });
});
