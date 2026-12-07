import { ChoiceGroup, SettingsGroup } from '@anvil/ui';
import type { AppPreferencesDto } from '@anvil/sdk';
import { useAppPreferences, useSaveAppPreferences } from './appPreferences';

type ThemeChoice = AppPreferencesDto['theme'];

const THEME_CHOICES = [
  {
    value: 'system',
    label: 'Follow system',
    help: 'Dark or light, whichever the OS uses; follows OS changes.',
  },
  { value: 'dark', label: 'Dark', help: 'Graphite surfaces. The default.' },
  { value: 'light', label: 'Light', help: 'Light grey surfaces for bright rooms.' },
  {
    value: 'high-contrast',
    label: 'High contrast',
    help: 'Black and white with thicker borders and larger controls.',
  },
] as const satisfies readonly { value: ThemeChoice; label: string; help: string }[];

const isThemeChoice = (value: string): value is ThemeChoice =>
  THEME_CHOICES.some((choice) => choice.value === value);

export function AppearanceSettings() {
  const preferences = useAppPreferences();
  const { saveAppPreferences, saveError } = useSaveAppPreferences();

  const chooseTheme = (value: string): void => {
    if (!isThemeChoice(value)) return;
    saveAppPreferences({ theme: value }, 'The theme was not saved.');
  };

  return (
    <SettingsGroup title="Theme">
      <ChoiceGroup
        legend="Theme"
        name="theme"
        options={THEME_CHOICES}
        value={preferences?.theme ?? 'dark'}
        onChange={chooseTheme}
      />
      {saveError === undefined ? null : (
        <p className="shell-settings-error" role="alert">
          {saveError}
        </p>
      )}
    </SettingsGroup>
  );
}
