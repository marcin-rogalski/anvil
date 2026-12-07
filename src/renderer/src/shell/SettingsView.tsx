import { SettingsPage } from '@anvil/ui';
import { ApprovalsSettings } from './ApprovalsSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { ExtensionsView } from './ExtensionsView';
import { GeneralSettings } from './GeneralSettings';
import { ListenerSettings } from './ListenerSettings';
import type { MenuEntry } from './menuEntries';
import type { SettingsSection } from './settingsSections';

export function SettingsView({
  section,
  surfaces,
}: {
  section: SettingsSection;
  surfaces: readonly MenuEntry[];
}) {
  return (
    <SettingsPage title={section.title} lead={section.lead}>
      {section.id === 'general' ? <GeneralSettings surfaces={surfaces} /> : null}
      {section.id === 'appearance' ? <AppearanceSettings /> : null}
      {section.id === 'approvals' ? <ApprovalsSettings /> : null}
      {section.id === 'listener' ? <ListenerSettings /> : null}
      {section.id === 'extensions' ? <ExtensionsView /> : null}
    </SettingsPage>
  );
}
