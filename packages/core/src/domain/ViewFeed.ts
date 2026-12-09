import type { SignalMessage } from './BusMessage';

/** Data a capability pushed to its own extension's open views, under a key it names. */
export interface ViewFeed {
  readonly extensionId: string;
  readonly key: string;
  readonly data: unknown;
}

const VIEW_FEED_TOPIC_PREFIX = 'views:';

export function toViewFeedSignal(feed: ViewFeed): SignalMessage {
  return {
    topic: `${VIEW_FEED_TOPIC_PREFIX}${feed.extensionId}`,
    payload: { key: feed.key, data: feed.data },
  };
}

export function findViewFeedInSignal(signal: SignalMessage): ViewFeed | undefined {
  if (!signal.topic.startsWith(VIEW_FEED_TOPIC_PREFIX)) return undefined;
  const extensionId = signal.topic.slice(VIEW_FEED_TOPIC_PREFIX.length);
  const payload = signal.payload;
  if (extensionId === '' || typeof payload !== 'object' || payload === null) return undefined;
  if (!('key' in payload) || typeof payload.key !== 'string' || payload.key === '')
    return undefined;
  return { extensionId, key: payload.key, data: 'data' in payload ? payload.data : undefined };
}
