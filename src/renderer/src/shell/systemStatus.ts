import { useSyncExternalStore } from 'react';
import { getIpcClient } from '@anvil/sdk';
import type { SystemStatusDto } from '@anvil/sdk';

// The footer and Settings read one copy, so it lives outside both.
let current: SystemStatusDto | undefined;
let isFollowing = false;
let pushedCount = 0;
const listeners = new Set<() => void>();

function publish(next: SystemStatusDto): void {
  current = next;
  for (const listener of listeners) listener();
}

// An event that lands while the first read is in flight is newer than that read.
export async function loadSystemStatus(): Promise<void> {
  if (!isFollowing) {
    getIpcClient().on('system.statusChanged', (status) => {
      pushedCount += 1;
      publish(status);
    });
    isFollowing = true;
  }
  const pushedBefore = pushedCount;
  const status = await getIpcClient().invoke('system.status', {});
  if (pushedCount === pushedBefore) publish(status);
}

export function isListeningOnRequestedPort(status: SystemStatusDto): boolean {
  return (
    status.state === 'listening' &&
    (status.requestedPort === 0 || status.requestedPort === status.port)
  );
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getCurrent = (): SystemStatusDto | undefined => current;

export function useSystemStatus(): SystemStatusDto | undefined {
  return useSyncExternalStore(subscribe, getCurrent, getCurrent);
}
