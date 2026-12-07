import { useEffect } from 'react';
import type { FactDto } from '@anvil/sdk';
import { useFacts } from '@anvil/sdk/react';
import { CHAT_MESSAGE_TYPES } from './threadMessages';

export interface ChatFacts {
  readonly facts: readonly FactDto[];
  readonly loading: boolean;
  readonly error: string | undefined;
}

// Threads are folded from the whole log, and pushed messages only arrive at its tail,
// so chat pages until no page is left.
export function useChatFacts(): ChatFacts {
  const { facts, hasMore, loading, error, loadMore } = useFacts({ types: CHAT_MESSAGE_TYPES });
  const isPaging = hasMore && error === undefined;
  useEffect(() => {
    if (isPaging && !loading) loadMore();
  }, [isPaging, loading, loadMore]);
  return { facts, loading: loading || isPaging, error };
}
