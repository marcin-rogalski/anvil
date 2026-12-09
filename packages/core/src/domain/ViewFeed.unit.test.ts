import { describe, expect, it } from 'vitest';
import { findViewFeedInSignal, toViewFeedSignal } from './ViewFeed';

describe('ViewFeed', () => {
  it('round-trips a feed through its signal', () => {
    const feed = { extensionId: 'anvil.chat-ui', key: 'sessions', data: [{ id: 's-1' }] };
    expect(findViewFeedInSignal(toViewFeedSignal(feed))).toEqual(feed);
  });

  it('ignores a signal on another topic', () => {
    expect(findViewFeedInSignal({ topic: 'stream:x', payload: { key: 'a' } })).toBeUndefined();
  });

  it('ignores a view signal without a key', () => {
    expect(findViewFeedInSignal({ topic: 'views:anvil.chat-ui', payload: {} })).toBeUndefined();
  });
});
