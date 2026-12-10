// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createIpcClient, setIpcClient } from '@anvil/sdk';
import type { RawIpcBridge } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatView } from './ChatView';
import { CHAT_UI_EXTENSION_ID } from './ChatUiPort';
import type {
  ShowContextInput,
  ShowConversationInput,
  ShowModelsInput,
  ShowSessionsInput,
} from './ChatUiPort';

type Listener = (payload: unknown) => void;

let listeners: Map<string, Listener[]>;
let requests: { channel: string; request: unknown }[];
let cleanup: (() => void) | undefined;

const RESPONSES: Record<string, unknown> = {
  'facts.record': { status: 'recorded' },
  'facts.list': { facts: [], hasMore: false },
  'streams.attach': { status: 'attached' },
  'streams.detach': { status: 'detached' },
};

const raw: RawIpcBridge = {
  invoke: async (channel: string, request: unknown) => {
    requests.push({ channel, request });
    return RESPONSES[channel];
  },
  on: (event: string, handler: Listener) => {
    listeners.set(event, [...(listeners.get(event) ?? []), handler]);
    return () => {
      listeners.set(
        event,
        (listeners.get(event) ?? []).filter((entry) => entry !== handler),
      );
    };
  },
};

async function push(event: string, payload: unknown): Promise<void> {
  await act(async () => {
    for (const handler of listeners.get(event) ?? []) handler(payload);
  });
}

const feed = (key: string, data: unknown) =>
  push('views.fed', { extensionId: CHAT_UI_EXTENSION_ID, key, data });

const recorded = () =>
  requests
    .filter((entry) => entry.channel === 'facts.record')
    .map((entry) => {
      const { type, payload } = entry.request as { type: string; payload: unknown };
      return { type, payload };
    });

const SESSIONS: ShowSessionsInput = {
  sessions: [
    {
      id: 's-1',
      title: 'Digest for Tuesday',
      status: 'working',
      isUnread: false,
      isPinned: false,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 's-2',
      title: 'Rename the inbox flow',
      status: 'idle',
      isUnread: false,
      isPinned: false,
      updatedAt: new Date().toISOString(),
    },
  ],
};

// One exchange without its reply: the session works, and the next prompt queues.
const CONVERSATION: ShowConversationInput = {
  sessionId: 's-1',
  entries: [
    {
      kind: 'exchange',
      id: 'e-1',
      prompt: 'Summarise yesterday in one line.',
      promptedAt: new Date().toISOString(),
      activity: [],
    },
  ],
  queuedPrompts: [],
};

const IDLE_CONVERSATION: ShowConversationInput = {
  sessionId: 's-1',
  entries: [
    {
      kind: 'exchange',
      id: 'e-0',
      prompt: 'Earlier question.',
      promptedAt: new Date().toISOString(),
      activity: [],
      reply: { state: 'done', text: 'Done.', finishedAt: new Date().toISOString() },
    },
  ],
  queuedPrompts: [],
};

const MODELS: ShowModelsInput = {
  models: [
    { model: 'stub-chat', contextTokens: 8192 },
    { model: 'stub-tiny', contextTokens: 4096 },
  ],
};

const CONTEXT: ShowContextInput = {
  sessionId: 's-1',
  model: 'stub-tiny',
  windowTokens: 4096,
  layers: [
    { name: 'Persona', tokens: 24 },
    { name: 'History', tokens: 0 },
    { name: 'Attachments', tokens: 0 },
  ],
  attachments: [],
};

async function mount(): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<ChatView />));
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  return container;
}

function find(container: HTMLElement, selector: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`nothing matches ${selector}`);
  return found;
}

async function click(container: HTMLElement, selector: string): Promise<void> {
  await act(async () => find(container, selector).click());
}

async function typeInto(input: HTMLInputElement, text: string): Promise<void> {
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setValue?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function pressKey(input: HTMLElement, key: string): Promise<void> {
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

async function submitPrompt(container: HTMLElement, text: string): Promise<void> {
  const prompt = find(container, 'textarea[aria-label="Prompt"]') as HTMLTextAreaElement;
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    setValue?.call(prompt, text);
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click(container, 'button[aria-label="Send"]');
}

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  listeners = new Map();
  requests = [];
  setIpcClient(createIpcClient(raw));
});

afterEach(() => cleanup?.());

describe('ChatView', () => {
  it('records that it opened, so a flow can feed it', async () => {
    await mount();
    expect(recorded()).toEqual([{ type: 'chat-ui.opened', payload: {} }]);
  });

  it('draws the sessions and the conversation flows feed it', async () => {
    const container = await mount();
    await feed('sessions', SESSIONS);
    await feed('conversation', CONVERSATION);
    expect(container.textContent).toContain('Digest for Tuesday');
    expect(container.textContent).toContain('Summarise yesterday in one line.');
    expect(find(container, '.anvil-list-item[data-selected]').textContent).toBe(
      'Digest for Tuesday',
    );
  });

  it('ignores a feed for another extension', async () => {
    const container = await mount();
    await push('views.fed', { extensionId: 'acme.other', key: 'sessions', data: SESSIONS });
    expect(container.textContent).not.toContain('Digest for Tuesday');
  });

  it('searches the log when the session search has a needle', async () => {
    RESPONSES['capabilities.invoke'] = {
      status: 'invoked',
      output: {
        results: [
          {
            id: 's-2',
            title: 'Rename the inbox flow',
            status: 'idle',
            isUnread: false,
            isPinned: false,
            updatedAt: new Date().toISOString(),
            snippet: '…the inbox <mark>flow</mark>…',
          },
        ],
      },
    };
    try {
      const container = await mount();
      await feed('sessions', SESSIONS);
      const search = find(container, 'input[aria-label="Search sessions"]') as HTMLInputElement;
      await typeInto(search, 'flow');
      await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));

      const invokes = requests.filter((entry) => entry.channel === 'capabilities.invoke');
      expect(invokes).toHaveLength(1);
      expect(invokes[0].request).toEqual({
        capabilityId: 'sessions.search',
        input: { query: 'flow' },
      });
      expect(container.textContent).toContain('Rename the inbox flow');
      expect(container.textContent).toContain('the inbox flow');
      expect(container.textContent).not.toContain('<mark>');
    } finally {
      delete RESPONSES['capabilities.invoke'];
    }
  });

  it('returns to the day groups when the search is cleared', async () => {
    RESPONSES['capabilities.invoke'] = { status: 'invoked', output: { results: [] } };
    try {
      const container = await mount();
      await feed('sessions', SESSIONS);
      const search = find(container, 'input[aria-label="Search sessions"]') as HTMLInputElement;
      await typeInto(search, 'flow');
      await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
      expect(container.textContent).toContain('No session matches');

      await typeInto(search, '');
      expect(container.textContent).toContain('Digest for Tuesday');
      expect(container.textContent).not.toContain('No session matches');
    } finally {
      delete RESPONSES['capabilities.invoke'];
    }
  });

  it('records a prompt for the open session', async () => {
    const container = await mount();
    await feed('conversation', IDLE_CONVERSATION);
    await submitPrompt(container, 'And the sensors?');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.promptSubmitted',
      payload: { sessionId: 's-1', text: 'And the sensors?' },
    });
  });

  it('queues the prompt while the session works instead of starting a second turn', async () => {
    const container = await mount();
    await feed('conversation', CONVERSATION);
    await submitPrompt(container, 'And the sensors?');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.promptQueued',
      payload: { sessionId: 's-1', text: 'And the sensors?' },
    });
    expect(recorded().map((fact) => fact.type)).not.toContain('chat-ui.promptSubmitted');
  });

  it('shows the queue and records the removal of a queued prompt', async () => {
    const container = await mount();
    await feed('conversation', {
      ...CONVERSATION,
      queuedPrompts: [{ id: 'q-1', text: 'And the sensors?' }],
    });
    expect(find(container, '.cv-queue').textContent).toContain('And the sensors?');
    await click(container, 'button[aria-label="Remove the queued prompt"]');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.queuedPromptRemoved',
      payload: { sessionId: 's-1', queuedPromptId: 'q-1' },
    });
  });

  it('shows the session model when the server lists it, else the first listed', async () => {
    const container = await mount();
    await feed('models', MODELS);
    await feed('conversation', CONVERSATION);
    const label = (): string => find(container, 'button[aria-label^="Model:"]').textContent;
    expect(label()).toBe('stub-chat');
    await feed('context', CONTEXT);
    expect(label()).toBe('stub-tiny');
  });

  it('keeps the model pick inside the session it belongs to', async () => {
    const container = await mount();
    await feed('models', MODELS);
    await feed('sessions', SESSIONS);
    await feed('conversation', CONVERSATION);
    await feed('context', CONTEXT);
    const other = [...container.querySelectorAll<HTMLElement>('.anvil-list-item-main')].find(
      (row) => row.textContent === 'Rename the inbox flow',
    );
    await act(async () => other?.click());
    // The other session's context has not arrived: the picker falls back to the first
    // listed model instead of carrying the former session's pick into the new prompt.
    await submitPrompt(container, 'Over there');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.promptSubmitted',
      payload: { sessionId: 's-2', text: 'Over there', model: 'stub-chat', contextTokens: 8192 },
    });
  });

  it('records the model pick as a fact for the open session', async () => {
    const container = await mount();
    await feed('models', MODELS);
    await feed('conversation', CONVERSATION);
    await click(container, 'button[aria-label^="Model:"]');
    const options = [...container.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    expect(options).toHaveLength(2);
    await act(async () => options[1]?.click());
    expect(recorded()).toContainEqual({
      type: 'chat-ui.modelSelected',
      payload: { sessionId: 's-1', model: 'stub-tiny', contextTokens: 4096 },
    });
    expect(find(container, 'button[aria-label^="Model:"]').textContent).toBe('stub-tiny');
  });

  it('sends the first listed model with a prompt when nothing is picked', async () => {
    const container = await mount();
    await feed('models', MODELS);
    await click(container, 'button[aria-label="New session"]');
    await submitPrompt(container, 'Start over');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.promptSubmitted',
      payload: { text: 'Start over', model: 'stub-chat', contextTokens: 8192 },
    });
  });

  it('sends the picked model for a session that does not exist yet, without a fact', async () => {
    const container = await mount();
    await feed('models', MODELS);
    await click(container, 'button[aria-label="New session"]');
    await click(container, 'button[aria-label^="Model:"]');
    const options = [...container.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    await act(async () => options[1]?.click());
    await submitPrompt(container, 'Start over');
    expect(recorded()).toEqual([
      { type: 'chat-ui.opened', payload: {} },
      {
        type: 'chat-ui.promptSubmitted',
        payload: { text: 'Start over', model: 'stub-tiny', contextTokens: 4096 },
      },
    ]);
  });

  it('records a prompt with no session after New session', async () => {
    const container = await mount();
    await feed('sessions', SESSIONS);
    await feed('conversation', CONVERSATION);
    await click(container, 'button[aria-label="New session"]');
    expect(container.textContent).toContain('Ask anything to start a session');
    await submitPrompt(container, 'Start over');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.promptSubmitted',
      payload: { text: 'Start over' },
    });
  });

  it('records a selection and waits for that session to be fed', async () => {
    const container = await mount();
    await feed('sessions', SESSIONS);
    await feed('conversation', CONVERSATION);
    const other = [...container.querySelectorAll<HTMLElement>('.anvil-list-item-main')].find(
      (row) => row.textContent === 'Rename the inbox flow',
    );
    await act(async () => other?.click());
    expect(recorded()).toContainEqual({
      type: 'chat-ui.sessionSelected',
      payload: { sessionId: 's-2' },
    });
    expect(container.textContent).not.toContain('Summarise yesterday in one line.');
  });

  it('records a pin as the state the person asked for', async () => {
    const container = await mount();
    await feed('sessions', SESSIONS);
    await click(container, 'button[aria-label="Pin Digest for Tuesday"]');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.pinToggled',
      payload: { sessionId: 's-1', isPinned: true },
    });
  });

  it('records a rename with the title typed into the row', async () => {
    const container = await mount();
    await feed('sessions', SESSIONS);
    await click(container, 'button[aria-label="Rename Digest for Tuesday"]');
    const title = find(container, 'input[aria-label="New title"]') as HTMLInputElement;
    await typeInto(title, 'Digest renamed');
    await pressKey(title, 'Enter');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.renameRequested',
      payload: { sessionId: 's-1', title: 'Digest renamed' },
    });
  });

  it('closes the rename on Escape without recording', async () => {
    const container = await mount();
    await feed('sessions', SESSIONS);
    await click(container, 'button[aria-label="Rename Digest for Tuesday"]');
    const title = find(container, 'input[aria-label="New title"]') as HTMLInputElement;
    await typeInto(title, 'Not kept');
    await pressKey(title, 'Escape');
    expect(container.querySelector('input[aria-label="New title"]')).toBeNull();
    expect(container.textContent).toContain('Digest for Tuesday');
    expect(recorded().map((fact) => fact.type)).not.toContain('chat-ui.renameRequested');
  });

  it('records an archive and moves the view when the open session goes', async () => {
    const container = await mount();
    await feed('sessions', SESSIONS);
    await feed('conversation', CONVERSATION);
    await click(container, 'button[aria-label="Archive Digest for Tuesday"]');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.archiveRequested',
      payload: { sessionId: 's-1' },
    });
    expect(container.textContent).toContain('Ask anything to start a session');
  });

  it('streams a reply into the exchange it answers', async () => {
    const container = await mount();
    await feed('conversation', CONVERSATION);
    await feed('reply', { sessionId: 's-1', exchangeId: 'e-1', streamId: 'stream-1' });
    expect(requests).toContainEqual({
      channel: 'streams.attach',
      request: { streamId: 'stream-1' },
    });
    await push('streams.chunk', { streamId: 'stream-1', chunks: ['One dropped ', 'webhook'] });
    await push('streams.chunk', { streamId: 'other', chunks: ['noise'] });
    expect(find(container, '.cv-reply[data-state="streaming"]').textContent).toBe(
      'One dropped webhook',
    );
    expect(container.querySelector('.cv-thinking')).toBeNull();
  });

  it('renders the markdown of a reply as a document, its list and all', async () => {
    const container = await mount();
    const at = new Date().toISOString();
    await feed('conversation', {
      sessionId: 's-1',
      entries: [
        {
          kind: 'exchange',
          id: 'e-1',
          prompt: 'Plan the digest',
          promptedAt: at,
          activity: [],
          reply: {
            state: 'done',
            text: 'Two steps:\n\n1. fetch the log\n2. summarise it',
            finishedAt: at,
          },
        },
      ],
      queuedPrompts: [],
    } satisfies ShowConversationInput);
    const reply = find(container, '.cv-reply-text');
    expect(reply.querySelectorAll('ol li')).toHaveLength(2);
    expect(reply.textContent).toContain('fetch the log');
  });

  it('folds the reasoning the reply stream carries, collapsed until opened', async () => {
    const container = await mount();
    await feed('conversation', CONVERSATION);
    await feed('reply', {
      sessionId: 's-1',
      exchangeId: 'e-1',
      streamId: 'stream-1',
      thinkingStreamId: 'think-1',
    });
    expect(requests).toContainEqual({
      channel: 'streams.attach',
      request: { streamId: 'think-1' },
    });
    await push('streams.chunk', { streamId: 'think-1', chunks: ['Weighing the ', 'options'] });
    expect(find(container, '.cv-thinking-toggle').textContent).toContain('Thinking');
    expect(container.querySelector('.cv-thinking-text')).toBeNull();
    await click(container, '.cv-thinking-toggle');
    expect(find(container, '.cv-thinking-text').textContent).toBe('Weighing the options');
  });

  it('shows the thought a finished reply recorded, folded', async () => {
    const container = await mount();
    const at = new Date().toISOString();
    await feed('conversation', {
      sessionId: 's-1',
      entries: [
        {
          kind: 'exchange',
          id: 'e-1',
          prompt: 'One',
          promptedAt: at,
          activity: [],
          reply: {
            state: 'done',
            text: 'Done',
            thinking: 'Checked the log first',
            finishedAt: at,
          },
        },
      ],
      queuedPrompts: [],
    } satisfies ShowConversationInput);
    expect(find(container, '.cv-thinking-toggle').textContent).toContain('Thought');
    expect(container.querySelector('.cv-thinking-text')).toBeNull();
    await click(container, '.cv-thinking-toggle');
    expect(find(container, '.cv-thinking-text').textContent).toBe('Checked the log first');
  });

  it('links each finished turn to its waterfall, however the reply ended', async () => {
    const container = await mount();
    const at = new Date().toISOString();
    await feed('conversation', {
      sessionId: 's-1',
      entries: [
        {
          kind: 'exchange',
          id: 'e-done',
          prompt: 'One',
          promptedAt: at,
          activity: [],
          traceId: 'trace-done',
          reply: { state: 'done', text: 'Done reply', finishedAt: at },
        },
        {
          kind: 'exchange',
          id: 'e-stopped',
          prompt: 'Two',
          promptedAt: at,
          activity: [],
          traceId: 'trace-stopped',
          reply: { state: 'stopped', text: 'Half a reply', finishedAt: at },
        },
        {
          kind: 'exchange',
          id: 'e-failed',
          prompt: 'Three',
          promptedAt: at,
          activity: [],
          traceId: 'trace-failed',
          reply: { state: 'failed', text: '', finishedAt: at, reason: 'The server refused.' },
        },
      ],
      queuedPrompts: [],
    } satisfies ShowConversationInput);
    const traceLinks = [...container.querySelectorAll<HTMLElement>('.cv-link')].filter(
      (button) => button.textContent === 'View trace',
    );
    expect(traceLinks).toHaveLength(3);
    await act(async () => traceLinks[2]?.click());
    expect(find(container, '.anvil-drawer-title').textContent).toBe('Trace');
    expect(requests).toContainEqual({
      channel: 'facts.list',
      request: { traceId: 'trace-failed' },
    });
  });

  it('folds the tool path to one row while the turn works and opens it to the calls', async () => {
    const container = await mount();
    await feed('conversation', {
      sessionId: 's-1',
      entries: [
        {
          kind: 'exchange',
          id: 'e-1',
          prompt: 'Add two and two.',
          promptedAt: new Date().toISOString(),
          activity: [],
          hops: [
            {
              text: 'Let me add that.',
              calls: [{ id: 'call-1', name: 'calc--add', arguments: { a: 2, b: 2 } }],
              results: [],
            },
          ],
        },
      ],
      queuedPrompts: [],
    } satisfies ShowConversationInput);
    // Folded: the row names what the model reached for and that it is still waiting.
    expect(find(container, '.cv-tool-fold-toggle').textContent).toContain('Working · calc--add');
    expect(container.querySelectorAll('.cv-tool-call')).toHaveLength(0);
    await click(container, '.cv-tool-fold-toggle');
    expect(find(container, '.cv-hop-text').textContent).toBe('Let me add that.');
    expect(find(container, '.cv-tool-call .cv-step-call').textContent).toBe('calc--add');
    expect(find(container, '.cv-tool-call').getAttribute('data-state')).toBe('waiting');
    expect(find(container, '.cv-tool-call .cv-step-meta').textContent).toBe('waiting');
  });

  it('shows the result under each call, a refusal reading as the model read it', async () => {
    const container = await mount();
    const at = new Date().toISOString();
    await feed('conversation', {
      sessionId: 's-1',
      entries: [
        {
          kind: 'exchange',
          id: 'e-1',
          prompt: 'Add two and two.',
          promptedAt: at,
          activity: [],
          hops: [
            {
              text: '',
              calls: [
                { id: 'call-1', name: 'calc--add', arguments: { a: 2, b: 2 } },
                { id: 'call-2', name: 'calc--delete', arguments: {} },
              ],
              results: [
                { callId: 'call-1', state: 'completed', text: '4' },
                { callId: 'call-2', state: 'failed', reason: 'a human rejected the call' },
              ],
            },
          ],
          reply: { state: 'done', text: 'Done.', finishedAt: at },
        },
      ],
      queuedPrompts: [],
    } satisfies ShowConversationInput);
    // Folded once the turn is done: the row counts the calls; opening it shows each result.
    expect(find(container, '.cv-tool-fold-toggle').textContent).toContain('Used 2 calls');
    expect(container.querySelectorAll('.cv-tool-call')).toHaveLength(0);
    await click(container, '.cv-tool-fold-toggle');
    expect(container.querySelectorAll('.cv-hop-text')).toHaveLength(0);
    const calls = [...container.querySelectorAll<HTMLElement>('.cv-tool-call')];
    expect(calls).toHaveLength(2);
    expect(calls[0]?.getAttribute('data-state')).toBe('completed');
    expect(calls[0]?.querySelector('.cv-step-meta')?.textContent).toBe('4');
    expect(calls[1]?.getAttribute('data-state')).toBe('failed');
    expect(calls[1]?.querySelector('.cv-step-meta')?.textContent).toBe('a human rejected the call');
  });

  it('records no Stop while the reply feed still names the previous exchange', async () => {
    const container = await mount();
    await feed('conversation', {
      ...CONVERSATION,
      entries: [
        {
          kind: 'exchange',
          id: 'e-0',
          prompt: 'Earlier',
          promptedAt: new Date().toISOString(),
          activity: [],
          reply: { state: 'done', text: 'Done', finishedAt: new Date().toISOString() },
        },
        ...CONVERSATION.entries,
      ],
    });
    await feed('reply', { sessionId: 's-1', exchangeId: 'e-0', streamId: 'st-0' });
    await click(container, 'button[aria-label="Stop"]');
    expect(recorded().map((fact) => fact.type)).not.toContain('chat-ui.stopRequested');
  });

  it('keeps each session draft when the person switches between sessions', async () => {
    const container = await mount();
    await feed('sessions', SESSIONS);
    await feed('conversation', CONVERSATION);
    const promptOf = (): string =>
      (find(container, 'textarea[aria-label="Prompt"]') as HTMLTextAreaElement).value;
    const typePrompt = async (text: string): Promise<void> => {
      const prompt = find(container, 'textarea[aria-label="Prompt"]') as HTMLTextAreaElement;
      await act(async () => {
        const setValue = Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype,
          'value',
        )?.set;
        setValue?.call(prompt, text);
        prompt.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };
    const clickSession = async (title: string): Promise<void> => {
      const row = [...container.querySelectorAll<HTMLElement>('.anvil-list-item-main')].find(
        (candidate) => candidate.textContent === title,
      );
      await act(async () => row?.click());
    };
    await typePrompt('draft for the digest');
    await clickSession('Rename the inbox flow');
    expect(promptOf()).toBe('');
    await typePrompt('draft for the rename');
    await clickSession('Digest for Tuesday');
    expect(promptOf()).toBe('draft for the digest');
  });

  it('clears the draft when the prompt is sent', async () => {
    const container = await mount();
    await feed('conversation', IDLE_CONVERSATION);
    await submitPrompt(container, 'Send me');
    expect((find(container, 'textarea[aria-label="Prompt"]') as HTMLTextAreaElement).value).toBe(
      '',
    );
    expect(recorded()).toContainEqual({
      type: 'chat-ui.promptSubmitted',
      payload: { sessionId: 's-1', text: 'Send me' },
    });
  });

  it('records Stop for the working session', async () => {
    const container = await mount();
    await feed('conversation', CONVERSATION);
    await feed('reply', { sessionId: 's-1', exchangeId: 'e-1', streamId: 'st-1' });
    await click(container, 'button[aria-label="Stop"]');
    expect(recorded()).toContainEqual({
      type: 'chat-ui.stopRequested',
      payload: { sessionId: 's-1', exchangeId: 'e-1', streamId: 'st-1' },
    });
  });
});
