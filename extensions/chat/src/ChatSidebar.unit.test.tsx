// @vitest-environment jsdom
import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { FactDto } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fact = (seq: number, type: string, time: string, payload: unknown): FactDto => ({
  id: `fact-${seq}`,
  seq,
  time,
  type,
  source: 'view',
  traceId: 'trace',
  payload,
});

const facts = [
  fact(1, 'chat.prompt', '2026-12-05T09:00:00.000Z', { threadId: 'chat', text: 'Morning digest' }),
  fact(2, 'reply.completed', '2026-12-05T09:01:00.000Z', { threadId: 'chat', text: 'All quiet.' }),
  fact(3, 'chat.prompt', '2026-12-06T09:00:00.000Z', {
    threadId: 'release',
    text: 'Release notes',
  }),
  fact(4, 'reply.completed', '2026-12-06T09:01:00.000Z', { threadId: 'release', text: 'v0.1.0' }),
];

let container: HTMLDivElement;
let root: Root;
let ChatSidebar: ComponentType;
let ChatView: ComponentType;

// The thread choice is module state shared by the sidebar and the view, so each test
// starts from fresh modules.
beforeEach(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetModules();
  const sdk = await import('@anvil/sdk');
  sdk.setIpcClient({
    invoke: async (channel: string) => {
      if (channel === 'facts.list') return { facts, hasMore: false };
      if (channel === 'capabilities.invoke') return { status: 'refused', reason: 'no provider' };
      return {};
    },
    on: () => () => {},
  } as unknown as Parameters<typeof sdk.setIpcClient>[0]);
  ({ ChatSidebar } = await import('./ChatSidebar'));
  ({ ChatView } = await import('./ChatView'));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <>
        <ChatSidebar />
        <ChatView />
      </>,
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const item = (label: string): HTMLButtonElement => {
  const found = [...container.querySelectorAll<HTMLButtonElement>('.anvil-sidebar-item')].find(
    (button) => button.querySelector('.anvil-sidebar-item-label')?.textContent === label,
  );
  if (found === undefined) throw new Error(`no thread item ${label}`);
  return found;
};

const shownMessages = (): string[] =>
  [...container.querySelectorAll('.chat-text')].map((text) => text.textContent ?? '');

describe('ChatSidebar', () => {
  it('lists the threads newest first and opens on the most recent one', () => {
    const labels = [...container.querySelectorAll('.anvil-sidebar-item-label')].map(
      (label) => label.textContent,
    );
    expect(labels).toEqual(['Release notes', 'Morning digest']);
    expect(item('Release notes').getAttribute('aria-current')).toBe('true');
    expect(shownMessages()).toEqual(['Release notes', 'v0.1.0']);
  });

  it('swaps the messages when another thread is chosen', async () => {
    await act(async () => item('Morning digest').click());
    expect(item('Morning digest').getAttribute('aria-current')).toBe('true');
    expect(item('Release notes').hasAttribute('aria-current')).toBe(false);
    expect(shownMessages()).toEqual(['Morning digest', 'All quiet.']);
  });

  it('starts an empty thread from the New thread action', async () => {
    const action = container.querySelector<HTMLButtonElement>('button[aria-label="New thread"]');
    await act(async () => action?.click());
    expect(item('Untitled thread').getAttribute('aria-current')).toBe('true');
    expect(shownMessages()).toEqual([]);
    expect(container.textContent).toContain('No messages yet');
  });
});
