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

describe('the chat UI port', () => {
  it('declares one extension id in the manifest, the module and the view', () => {
    expect(manifest.id).toBe(CHAT_UI_EXTENSION_ID);
    expect(extension.id).toBe(CHAT_UI_EXTENSION_ID);
  });

  it('registers exactly the show capabilities the view reads', () => {
    const moduleIds = extension.capabilities.map((capability) => capability.descriptor.id);
    expect(moduleIds.toSorted()).toEqual(feedIds.toSorted());
    expect(manifest.contributions.capabilities.toSorted()).toEqual(feedIds.toSorted());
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

  it('declares every fact type the view records', () => {
    const recorded: (keyof ChatUiFactPayloads)[] = [
      'chat-ui.opened',
      'chat-ui.promptSubmitted',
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
