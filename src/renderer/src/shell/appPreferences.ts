import { useState, useSyncExternalStore } from 'react';
import { getIpcClient } from '@anvil/sdk';
import type { AppPreferencesDto, IpcRequest, IpcResponse } from '@anvil/sdk';

const PREFERENCES_CHANGED = 'app.preferences.changed';

// The shell route, its sidebar and every section read one copy, so it lives outside them.
let current: AppPreferencesDto | undefined;
let isFollowing = false;
const listeners = new Set<() => void>();

function publish(next: AppPreferencesDto): void {
  current = next;
  for (const listener of listeners) listener();
}

async function reloadAppPreferences(): Promise<void> {
  const { preferences } = await getIpcClient().invoke('preferences.get', {});
  publish(preferences);
}

// A change saved anywhere, by this window, another one or an approved agent, arrives
// as its fact, so every reader follows the store rather than its own save.
export async function loadAppPreferences(): Promise<void> {
  if (!isFollowing) {
    getIpcClient().on('facts.appended', ({ fact }) => {
      if (fact.type === PREFERENCES_CHANGED) void reloadAppPreferences().catch(() => {});
    });
    isFollowing = true;
  }
  await reloadAppPreferences();
}

async function saveAppPreferences(
  changes: IpcRequest<'preferences.save'>['changes'],
): Promise<IpcResponse<'preferences.save'>> {
  const result = await getIpcClient().invoke('preferences.save', { changes });
  if (result.preferences !== undefined) publish(result.preferences);
  return result;
}

export function useSaveAppPreferences(): {
  saveAppPreferences: (
    changes: IpcRequest<'preferences.save'>['changes'],
    failureMessage: string,
  ) => void;
  saveError: string | undefined;
} {
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const save = (
    changes: IpcRequest<'preferences.save'>['changes'],
    failureMessage: string,
  ): void => {
    setSaveError(undefined);
    saveAppPreferences(changes)
      .then((result) => {
        if (result.status !== 'saved') setSaveError(failureMessage);
      })
      .catch((error: unknown) => {
        setSaveError(error instanceof Error ? error.message : String(error));
      });
  };
  return { saveAppPreferences: save, saveError };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getCurrent = (): AppPreferencesDto | undefined => current;

export function useAppPreferences(): AppPreferencesDto | undefined {
  return useSyncExternalStore(subscribe, getCurrent, getCurrent);
}
