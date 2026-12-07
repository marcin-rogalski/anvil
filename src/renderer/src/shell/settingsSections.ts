import type { IconName } from '@anvil/ui';

export type SettingsSectionId = 'general' | 'appearance' | 'approvals' | 'listener' | 'extensions';

export interface SettingsSection {
  readonly id: SettingsSectionId;
  readonly title: string;
  readonly icon: IconName;
  readonly lead: string;
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    id: 'general',
    title: 'General',
    icon: 'gear',
    lead: 'How Anvil starts and what it does when its windows close.',
  },
  {
    id: 'appearance',
    title: 'Appearance',
    icon: 'inspector',
    lead: 'The theme applies to every surface, including the ones extensions add.',
  },
  {
    id: 'approvals',
    title: 'Approvals',
    icon: 'shield',
    lead: 'Sensitive operations that agents request wait for your decision.',
  },
  {
    id: 'listener',
    title: 'Listener and MCP',
    icon: 'webhook',
    lead: 'The local HTTP port webhooks and MCP clients reach. Only this machine can connect.',
  },
  {
    id: 'extensions',
    title: 'Extensions',
    icon: 'blocks',
    lead: 'Settings each extension declares. Their state lives in the inspector.',
  },
];

const SETTINGS_ROUTE = 'settings';

export function toSettingsRoute(sectionId: SettingsSectionId): string {
  return `${SETTINGS_ROUTE}/${sectionId}`;
}

export function toExtensionSettingsRoute(extensionId: string): string {
  return `${toSettingsRoute('extensions')}/${encodeURIComponent(extensionId)}`;
}

export function findExtensionIdFromRoute(route: string): string | undefined {
  const [head, sectionId, encodedId, ...rest] = route.split('/');
  if (head !== SETTINGS_ROUTE || sectionId !== 'extensions') return undefined;
  if (encodedId === undefined || encodedId === '' || rest.length > 0) return undefined;
  try {
    return decodeURIComponent(encodedId);
  } catch {
    return undefined;
  }
}

// The tray and ⌘, open the bare route, and a section the app no longer has still lands
// in settings, on its first section.
export function findSettingsSectionFromRoute(route: string): SettingsSection | undefined {
  const [head, sectionId] = route.split('/');
  if (head !== SETTINGS_ROUTE) return undefined;
  return SETTINGS_SECTIONS.find((section) => section.id === sectionId) ?? SETTINGS_SECTIONS[0];
}
