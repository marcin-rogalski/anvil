import type { IpcResponse, ViewContribution } from '@anvil/sdk';

export type ExtensionListing = IpcResponse<'extensions.list'>['extensions'][number];

export interface MenuEntry extends ViewContribution {
  readonly extensionId: string;
}

// The menu is the approval-gated view registration: only approved extensions'
// contributions appear, ordered as their authors set them, id as the tie-break.
export function menuEntriesFrom(extensions: readonly ExtensionListing[]): MenuEntry[] {
  return extensions
    .filter((entry) => entry.status === 'approved')
    .flatMap((entry) =>
      (entry.views ?? []).map((view) => ({
        id: view.id,
        title: view.title,
        order: view.order,
        icon: view.icon,
        region: view.region,
        opensWide: view.opensWide,
        extensionId: entry.extensionId,
      })),
    )
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
}
