import { useEffect, useState } from 'react';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';

export type ExtensionEntry = IpcResponse<'extensions.list'>['extensions'][number];

export type ExtensionListingState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly entries: readonly ExtensionEntry[] };

export const toMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function useExtensionListing(): {
  readonly state: ExtensionListingState;
  readonly refresh: () => void;
} {
  const [state, setState] = useState<ExtensionListingState>({ kind: 'loading' });
  const [refreshKey, setRefreshKey] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey only re-triggers the fetch; nothing in the body reads it
  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('extensions.list', {})
      .then((response) => {
        if (live) setState({ kind: 'ready', entries: response.extensions });
      })
      .catch((error: unknown) => {
        if (live) setState({ kind: 'failed', message: toMessage(error) });
      });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  return { state, refresh: () => setRefreshKey((key) => key + 1) };
}
