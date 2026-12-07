import type { ComponentType } from 'react';
import type { IconName } from '@anvil/ui';
import type { SettingsEntry } from './settingsEntries';

type SettingsSectionId = 'general' | 'appearance' | 'listener' | 'extensions';

export interface SettingsSection {
  readonly id: SettingsSectionId;
  readonly title: string;
  readonly icon: IconName;
  readonly lead: string;
}

// What a settings route renders: one of the app's own sections, or an extension's
// contributed section carrying its bundled component when the renderer has one.
export type ResolvedSettingsSection =
  | { readonly kind: 'app'; readonly section: SettingsSection }
  | {
      readonly kind: 'contributed';
      readonly entry: SettingsEntry;
      readonly component: ComponentType | undefined;
    };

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

// The stale-route fallback and the sidebar's first entry both need one section; the
// list above is a literal, so its first entry always exists.
export const FIRST_SETTINGS_SECTION: SettingsSection = SETTINGS_SECTIONS[0] as SettingsSection;

const SETTINGS_ROUTE = 'settings';

export function toSettingsRoute(sectionId: string): string {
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

// A settings route names its section by id alone; which contributed sections exist is
// the listing's answer, so only the shell resolves the id to a section. The tray and
// ⌘, open the bare route, which lands on the first app section.
export function findSettingsSectionIdFromRoute(route: string): string | undefined {
  const [head, sectionId] = route.split('/');
  if (head !== SETTINGS_ROUTE) return undefined;
  return sectionId === undefined || sectionId === '' ? FIRST_SETTINGS_SECTION.id : sectionId;
}
