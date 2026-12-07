import { SidebarDivider, SidebarItem, SidebarSection } from '@anvil/ui';
import type { SettingsEntry } from './settingsEntries';
import { SETTINGS_SECTIONS, toSettingsRoute } from './settingsSections';

export interface SettingsSidebarProps {
  readonly sectionId: string;
  readonly entries: readonly SettingsEntry[];
  readonly onNavigate: (route: string) => void;
}

export function SettingsSidebar({ sectionId, entries, onNavigate }: SettingsSidebarProps) {
  return (
    <SidebarSection title="Settings">
      {SETTINGS_SECTIONS.map((section) => (
        <SidebarItem
          key={section.id}
          label={section.title}
          icon={section.icon}
          current={section.id === sectionId}
          onSelect={() => onNavigate(toSettingsRoute(section.id))}
        />
      ))}
      {entries.length === 0 ? null : <SidebarDivider />}
      {entries.map((entry) => (
        <SidebarItem
          key={entry.id}
          label={entry.title}
          icon={entry.icon}
          current={entry.id === sectionId}
          onSelect={() => onNavigate(toSettingsRoute(entry.id))}
        />
      ))}
    </SidebarSection>
  );
}
