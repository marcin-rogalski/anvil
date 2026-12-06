import type { IpcResponse } from '@anvil/sdk';

type ExtensionListing = IpcResponse<'extensions.list'>['extensions'][number];

export type ExtensionStatus = 'active' | 'approved' | 'pending' | 'invalid';

/** The status the settings surface shows: an approved extension that is loaded is
 * active; one whose folder drifted is pending again (discovery re-classifies it). */
export function statusFrom(entry: ExtensionListing): ExtensionStatus {
  if (entry.status === 'approved') return entry.loaded ? 'active' : 'approved';
  return entry.status;
}
