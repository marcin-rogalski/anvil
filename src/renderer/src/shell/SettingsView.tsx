import { SettingsPage } from '@anvil/ui';
import { AppearanceSettings } from './AppearanceSettings';
import { ExtensionsView } from './ExtensionsView';
import type { SettingsSection } from './settingsSections';

export function SettingsView({ section }: { section: SettingsSection }) {
  return (
    <SettingsPage title={section.title} lead={section.lead}>
      {section.id === 'appearance' ? <AppearanceSettings /> : null}
      {section.id === 'extensions' ? <ExtensionsView /> : null}
    </SettingsPage>
  );
}
