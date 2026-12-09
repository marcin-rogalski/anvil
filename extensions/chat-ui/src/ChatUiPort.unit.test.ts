import type { CallContext, ViewFeedUpdate } from '@anvil/sdk';
import { z } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import manifest from '../anvil.extension.json';
import extension from '../index.js';
import { CHAT_UI_EXTENSION_ID, CHAT_UI_FEEDS } from './ChatUiPort';
import type { ChatUiFactPayloads } from './ChatUiPort';

const feedIds = Object.keys(CHAT_UI_FEEDS) as (keyof typeof CHAT_UI_FEEDS)[];

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the module declares no capability "${id}"`);
  return found;
};

function contextFeeding(fed: ViewFeedUpdate[]): CallContext {
  return { feedViews: (update: ViewFeedUpdate) => fed.push(update) } as unknown as CallContext;
}

function contextReplaying(
  triggerPayload: Record<string, unknown>,
  emitted: { type: string; payload: Record<string, unknown> }[],
): CallContext {
  return {
    triggerFact: { type: 'chat-ui.retryRequested', payload: triggerPayload },
    emit: async (fact: { type: string; payload: Record<string, unknown> }) => {
      emitted.push(fact);
    },
  } as unknown as CallContext;
}

function contextRecording(
  emitted: { type: string; payload: Record<string, unknown> }[],
): CallContext {
  return {
    emit: async (fact: { type: string; payload: Record<string, unknown> }) => {
      emitted.push(fact);
    },
  } as unknown as CallContext;
}

const replayOf = () => capabilityOf('chat-ui.replayPrompt');
const submitQueuedOf = () => capabilityOf('chat-ui.submitQueuedPrompt');

// The failed exchange a retry replays: the log gave it its reply already.
const ENTRIES = [
  {
    kind: 'exchange',
    id: 'e-1',
    prompt: 'Summarise yesterday.',
    promptedAt: new Date().toISOString(),
    activity: [],
    reply: {
      state: 'failed',
      text: '',
      finishedAt: new Date().toISOString(),
      reason: 'The server refused.',
    },
  },
];

describe('the chat UI port', () => {
  it('declares one extension id in the manifest, the module and the view', () => {
    expect(manifest.id).toBe(CHAT_UI_EXTENSION_ID);
    expect(extension.id).toBe(CHAT_UI_EXTENSION_ID);
  });

  it('registers the show capabilities the view reads and the commands the flows drive', () => {
    const moduleIds = extension.capabilities.map((capability) => capability.descriptor.id);
    const expected = [...feedIds, 'chat-ui.replayPrompt', 'chat-ui.submitQueuedPrompt'].toSorted();
    expect(moduleIds.toSorted()).toEqual(expected);
    expect(manifest.contributions.capabilities.toSorted()).toEqual(expected);
  });

  it.each(feedIds)('gives %s the input shape the view parses', (id) => {
    const moduleShape = z.toJSONSchema(capabilityOf(id).descriptor.inputSchema);
    expect(moduleShape).toEqual(z.toJSONSchema(CHAT_UI_FEEDS[id].schema));
  });

  it.each(feedIds)('feeds %s under the key the view reads', async (id) => {
    const fed: ViewFeedUpdate[] = [];
    await capabilityOf(id).run({ marker: id }, contextFeeding(fed));
    expect(fed).toEqual([{ key: CHAT_UI_FEEDS[id].key, data: { marker: id } }]);
  });

  it("records the failed exchange's prompt again with the session's model", async () => {
    const emitted: { type: string; payload: Record<string, unknown> }[] = [];
    await replayOf().run(
      { entries: ENTRIES, model: 'stub-tiny', contextTokens: 4096 },
      contextReplaying({ sessionId: 's-1', exchangeId: 'e-1' }, emitted),
    );
    expect(emitted).toEqual([
      {
        type: 'chat-ui.promptSubmitted',
        payload: {
          sessionId: 's-1',
          text: 'Summarise yesterday.',
          model: 'stub-tiny',
          contextTokens: 4096,
        },
      },
    ]);
  });

  it('omits the model when the history names none', async () => {
    const emitted: { type: string; payload: Record<string, unknown> }[] = [];
    await replayOf().run(
      { entries: ENTRIES },
      contextReplaying({ sessionId: 's-1', exchangeId: 'e-1' }, emitted),
    );
    expect(emitted[0]?.payload).toEqual({ sessionId: 's-1', text: 'Summarise yesterday.' });
    expect(emitted[0]?.payload).not.toHaveProperty('model');
  });

  it('queues the replay while a later turn still works', async () => {
    const emitted: { type: string; payload: Record<string, unknown> }[] = [];
    await replayOf().run(
      {
        entries: [
          ...ENTRIES,
          {
            kind: 'exchange',
            id: 'e-2',
            prompt: 'A turn in flight',
            promptedAt: new Date().toISOString(),
            activity: [],
          },
        ],
        model: 'stub-tiny',
        contextTokens: 4096,
      },
      contextReplaying({ sessionId: 's-1', exchangeId: 'e-1' }, emitted),
    );
    expect(emitted).toEqual([
      {
        type: 'chat-ui.promptQueued',
        payload: {
          sessionId: 's-1',
          text: 'Summarise yesterday.',
          model: 'stub-tiny',
          contextTokens: 4096,
        },
      },
    ]);
  });

  it('rejects when the history holds no such exchange', async () => {
    const emitted: { type: string; payload: Record<string, unknown> }[] = [];
    await expect(
      replayOf().run(
        { entries: ENTRIES },
        contextReplaying({ sessionId: 's-1', exchangeId: 'e-9' }, emitted),
      ),
    ).rejects.toThrow(/no exchange e-9/);
    expect(emitted).toEqual([]);
  });

  it('rejects when neither the input nor the trigger names the exchange', async () => {
    const emitted: { type: string; payload: Record<string, unknown> }[] = [];
    await expect(
      replayOf().run({ entries: ENTRIES }, contextReplaying({ sessionId: 's-1' }, emitted)),
    ).rejects.toThrow(/no exchange id/);
    expect(emitted).toEqual([]);
  });

  it('records the queued prompt the drain popped, with the model it waited on', async () => {
    const emitted: { type: string; payload: Record<string, unknown> }[] = [];
    await submitQueuedOf().run(
      { sessionId: 's-1', text: 'Second question', model: 'stub-tiny', contextTokens: 4096 },
      contextRecording(emitted),
    );
    expect(emitted).toEqual([
      {
        type: 'chat-ui.promptSubmitted',
        payload: {
          sessionId: 's-1',
          text: 'Second question',
          model: 'stub-tiny',
          contextTokens: 4096,
        },
      },
    ]);
  });

  it('omits the model the queued prompt waited on when it names none', async () => {
    const emitted: { type: string; payload: Record<string, unknown> }[] = [];
    await submitQueuedOf().run(
      { sessionId: 's-1', text: 'Second question' },
      contextRecording(emitted),
    );
    expect(emitted[0]?.payload).toEqual({ sessionId: 's-1', text: 'Second question' });
    expect(emitted[0]?.payload).not.toHaveProperty('model');
  });

  it('records nothing when the drain popped no prompt', async () => {
    const emitted: { type: string; payload: Record<string, unknown> }[] = [];
    await submitQueuedOf().run({ sessionId: 's-1' }, contextRecording(emitted));
    expect(emitted).toEqual([]);
  });

  it('declares every fact type the view records', () => {
    const recorded: (keyof ChatUiFactPayloads)[] = [
      'chat-ui.opened',
      'chat-ui.promptSubmitted',
      'chat-ui.promptQueued',
      'chat-ui.stopRequested',
      'chat-ui.sessionSelected',
      'chat-ui.pinToggled',
      'chat-ui.renameRequested',
      'chat-ui.archiveRequested',
      'chat-ui.retryRequested',
      'chat-ui.compactRequested',
      'chat-ui.queuedPromptRemoved',
      'chat-ui.modelSelected',
    ];
    const declared = manifest.contributions.factTypes.map((factType) => factType.type);
    expect(declared.toSorted()).toEqual(recorded.toSorted());
  });
});
