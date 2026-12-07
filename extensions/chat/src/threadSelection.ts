import { useSyncExternalStore } from 'react';
import type { ChatThread } from './threadList';

// Outside senders post into this thread, so it stays the one a fresh log opens on.
const DEFAULT_THREAD_ID = 'chat';

// The shell renders the sidebar and the content as siblings, so the choice they share
// lives outside both.
let chosenThreadId: string | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function chooseThread(threadId: string): void {
  chosenThreadId = threadId;
  for (const listener of listeners) listener();
}

export function startThread(): void {
  chooseThread(`thread-${crypto.randomUUID()}`);
}

const getChosenThreadId = (): string | undefined => chosenThreadId;

export function useChosenThreadId(): string | undefined {
  return useSyncExternalStore(subscribe, getChosenThreadId, getChosenThreadId);
}

// Until the user picks one, the view follows the most recently active thread.
export function getActiveThreadId(
  chosen: string | undefined,
  threads: readonly ChatThread[],
): string {
  return chosen ?? threads[0]?.id ?? DEFAULT_THREAD_ID;
}
