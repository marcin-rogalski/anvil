import { SettingsBackButton, SettingsPage } from '@anvil/ui';
import { AppearanceSettings } from './AppearanceSettings';
import { ExtensionsSettings } from './ExtensionsSettings';
import { GeneralSettings } from './GeneralSettings';
import { ListenerSettings } from './ListenerSettings';
import type { MenuEntry } from './menuEntries';
import { type ResolvedSettingsSection, toSettingsRoute } from './settingsSections';
import { SettingsForm } from './SettingsForm';
import { ViewErrorBoundary } from './ViewErrorBoundary';

const EXTENSION_DETAIL_LEAD = 'Settings this extension declares.';

export function SettingsView({
  section,
  extensionId,
  surfaces,
  onNavigate,
}: {
  section: ResolvedSettingsSection;
  extensionId: string | undefined;
  surfaces: readonly MenuEntry[];
  onNavigate: (route: string) => void;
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
  const isExtensionDetail = appSection.id === 'extensions' && extensionId !== undefined;
  return (
    <SettingsPage
      title={isExtensionDetail ? extensionId : appSection.title}
      lead={isExtensionDetail ? EXTENSION_DETAIL_LEAD : appSection.lead}
      back={
        isExtensionDetail ? (
          <SettingsBackButton
            label={appSection.title}
            onClick={() => onNavigate(toSettingsRoute('extensions'))}
          />
        ) : undefined
      }
    >
      {appSection.id === 'general' ? <GeneralSettings surfaces={surfaces} /> : null}
      {appSection.id === 'appearance' ? <AppearanceSettings /> : null}
      {appSection.id === 'listener' ? <ListenerSettings /> : null}
      {appSection.id === 'extensions' ? (
        <ExtensionsSettings extensionId={extensionId} onNavigate={onNavigate} />
      ) : null}
    </SettingsPage>
  );
}
