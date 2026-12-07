import { SettingsPage } from '@anvil/ui';
import { AppearanceSettings } from './AppearanceSettings';
import { ExtensionsSettings } from './ExtensionsSettings';
import { GeneralSettings } from './GeneralSettings';
import { ListenerSettings } from './ListenerSettings';
import type { MenuEntry } from './menuEntries';
import type { ResolvedSettingsSection } from './settingsSections';
import { SettingsForm } from './SettingsForm';
import { ViewErrorBoundary } from './ViewErrorBoundary';

const EXTENSION_DETAIL_LEAD = 'Settings this extension declares.';

export function SettingsView({
  section,
  surfaces,
}: {
  section: ResolvedSettingsSection;
  surfaces: readonly MenuEntry[];
}) {
  if (section.kind === 'contributed') {
    const { entry } = section;
    const Component = section.component;
    return (
      <SettingsPage title={entry.title} lead={EXTENSION_DETAIL_LEAD}>
        {Component === undefined ? (
          <SettingsForm extensionId={entry.extensionId} onSaved={() => undefined} />
        ) : (
          <ViewErrorBoundary viewId={entry.id}>
            <Component />
          </ViewErrorBoundary>
        )}
      </SettingsPage>
    );
  }
  const appSection = section.section;
  return (
    <SettingsPage title={appSection.title} lead={appSection.lead}>
      {appSection.id === 'general' ? <GeneralSettings surfaces={surfaces} /> : null}
      {appSection.id === 'appearance' ? <AppearanceSettings /> : null}
      {appSection.id === 'listener' ? <ListenerSettings /> : null}
      {appSection.id === 'extensions' ? <ExtensionsSettings /> : null}
    </SettingsPage>
  );
}
