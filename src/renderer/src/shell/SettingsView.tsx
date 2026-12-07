import { SettingsBackButton, SettingsPage } from '@anvil/ui';
import { ApprovalsSettings } from './ApprovalsSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { ExtensionsSettings } from './ExtensionsSettings';
import { GeneralSettings } from './GeneralSettings';
import { ListenerSettings } from './ListenerSettings';
import type { MenuEntry } from './menuEntries';
import { type SettingsSection, toSettingsRoute } from './settingsSections';

const EXTENSION_DETAIL_LEAD = 'Settings this extension declares.';

export function SettingsView({
  section,
  extensionId,
  surfaces,
  onNavigate,
}: {
  section: SettingsSection;
  extensionId: string | undefined;
  surfaces: readonly MenuEntry[];
  onNavigate: (route: string) => void;
}) {
  const isExtensionDetail = section.id === 'extensions' && extensionId !== undefined;
  return (
    <SettingsPage
      title={isExtensionDetail ? extensionId : section.title}
      lead={isExtensionDetail ? EXTENSION_DETAIL_LEAD : section.lead}
      back={
        isExtensionDetail ? (
          <SettingsBackButton
            label={section.title}
            onClick={() => onNavigate(toSettingsRoute('extensions'))}
          />
        ) : undefined
      }
    >
      {section.id === 'general' ? <GeneralSettings surfaces={surfaces} /> : null}
      {section.id === 'appearance' ? <AppearanceSettings /> : null}
      {section.id === 'approvals' ? <ApprovalsSettings /> : null}
      {section.id === 'listener' ? <ListenerSettings /> : null}
      {section.id === 'extensions' ? (
        <ExtensionsSettings extensionId={extensionId} onNavigate={onNavigate} />
      ) : null}
    </SettingsPage>
  );
}
