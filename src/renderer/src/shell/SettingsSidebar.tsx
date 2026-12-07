import { SidebarItem, SidebarSection } from '@anvil/ui';
import { SETTINGS_SECTIONS, type SettingsSectionId, toSettingsRoute } from './settingsSections';

export interface SettingsSidebarProps {
  readonly sectionId: SettingsSectionId;
  readonly onNavigate: (route: string) => void;
}

export function SettingsSidebar({ sectionId, onNavigate }: SettingsSidebarProps) {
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
    </SidebarSection>
  );
}
