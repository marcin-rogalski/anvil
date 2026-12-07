import type { IconName } from '@anvil/ui';
import type { ExtensionListing } from './menuEntries';

export interface SettingsEntry {
  readonly id: string;
  readonly title: string;
  readonly icon: IconName;
  readonly extensionId: string;
}

// The approval gate works the same as the surface menu: only approved extensions'
// settings sections appear, ordered as their authors set them, id as the tie-break.
export function settingsEntriesFrom(extensions: readonly ExtensionListing[]): SettingsEntry[] {
  return extensions
    .filter((entry) => entry.status === 'approved' && entry.enabled)
    .flatMap((entry) =>
      (entry.settings ?? []).map((contribution) => ({
        contribution,
        extensionId: entry.extensionId,
      })),
    )
    .sort(
      (left, right) =>
        left.contribution.order - right.contribution.order ||
        left.contribution.id.localeCompare(right.contribution.id),
    )
    .map(({ contribution, extensionId }) => ({
      id: contribution.id,
      title: contribution.title,
      icon: contribution.icon ?? 'gear',
      extensionId,
    }));
}
