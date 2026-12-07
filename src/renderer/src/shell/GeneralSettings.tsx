import { SettingsGroup, SettingsRow, Select, Toggle, type SelectOption } from '@anvil/ui';
import { useAppPreferences, useSaveAppPreferences } from './appPreferences';
import type { MenuEntry } from './menuEntries';

const LAST_SURFACE_VALUE = '';

function listOpenOnOptions(
  surfaces: readonly MenuEntry[],
  openOnSurfaceId: string | null,
): readonly SelectOption[] {
  const options: SelectOption[] = [
    { value: LAST_SURFACE_VALUE, label: 'The last surface' },
    ...surfaces.map((surface) => ({ value: surface.id, label: surface.title })),
  ];
  if (openOnSurfaceId !== null && !surfaces.some((surface) => surface.id === openOnSurfaceId)) {
    options.push({ value: openOnSurfaceId, label: openOnSurfaceId });
  }
  return options;
}

export function GeneralSettings({ surfaces }: { surfaces: readonly MenuEntry[] }) {
  const preferences = useAppPreferences();
  const { saveAppPreferences, saveError } = useSaveAppPreferences();
  const openOnSurfaceId = preferences?.openOnSurfaceId ?? null;

  return (
    <SettingsGroup>
      <SettingsRow
        label="Keep running with every window closed"
        help="The log, the listener, schedules and MCP keep working. The menu bar icon reopens the window."
        control={
          <Toggle
            ariaLabel="Keep running with every window closed"
            checked={preferences?.keepRunningWithWindowsClosed ?? true}
            onChange={(checked) =>
              saveAppPreferences(
                { keepRunningWithWindowsClosed: checked },
                'Keeping Anvil running was not saved.',
              )
            }
          />
        }
      />
      <SettingsRow
        label="Open at login"
        help="Starts Anvil in the menu bar when you log in."
        control={
          <Toggle
            ariaLabel="Open at login"
            checked={preferences?.openAtLogin ?? false}
            onChange={(checked) =>
              saveAppPreferences({ openAtLogin: checked }, 'Opening at login was not saved.')
            }
          />
        }
      />
      <SettingsRow
        label="Start minimized"
        help="Starts Anvil into the menu bar without a window; the tray opens it."
        control={
          <Toggle
            ariaLabel="Start minimized"
            checked={preferences?.startMinimized ?? false}
            onChange={(checked) =>
              saveAppPreferences({ startMinimized: checked }, 'Starting minimized was not saved.')
            }
          />
        }
      />
      <SettingsRow
        label="Open on"
        help="The surface the window shows when it opens."
        control={
          <Select
            ariaLabel="Open on"
            value={openOnSurfaceId ?? LAST_SURFACE_VALUE}
            options={listOpenOnOptions(surfaces, openOnSurfaceId)}
            onChange={(value) =>
              saveAppPreferences(
                { openOnSurfaceId: value === LAST_SURFACE_VALUE ? null : value },
                'The opening surface was not saved.',
              )
            }
          />
        }
      />
      {saveError === undefined ? null : (
        <p className="shell-settings-error" role="alert">
          {saveError}
        </p>
      )}
    </SettingsGroup>
  );
}
