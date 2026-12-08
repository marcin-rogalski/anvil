import { useSyncExternalStore } from 'react';

// The shell mounts the sidebar and the content as separate components, so the choice the
// list makes travels through this store, not through props.
let selectedFlowId: string | undefined;
let newFlowRequests = 0;
let listRefreshRequests = 0;
const listeners = new Set<() => void>();

const notify = (): void => {
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function selectFlow(flowId: string | undefined): void {
  selectedFlowId = flowId;
  notify();
}

// The ask drops the selection: a row still selected would reopen itself over the draft.
export function requestNewFlow(): void {
  selectedFlowId = undefined;
  newFlowRequests += 1;
  notify();
}

// The sidebar's Refresh re-reads its own list; the canvas holds a second copy to open
// flows from, and this ask is what carries the Refresh across to it.
export function requestListRefresh(): void {
  listRefreshRequests += 1;
  notify();
}

export function useSelectedFlowId(): string | undefined {
  return useSyncExternalStore(
    subscribe,
    () => selectedFlowId,
    () => selectedFlowId,
  );
}

export function useNewFlowRequests(): number {
  return useSyncExternalStore(
    subscribe,
    () => newFlowRequests,
    () => newFlowRequests,
  );
}

export function useListRefreshRequests(): number {
  return useSyncExternalStore(
    subscribe,
    () => listRefreshRequests,
    () => listRefreshRequests,
  );
}
