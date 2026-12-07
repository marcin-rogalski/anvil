import { useState } from 'react';
import { ChoiceGroup, SettingsGroup, type ThemeName } from '@anvil/ui';
import { saveAppPreferences, useAppPreferences } from './appPreferences';

const THEME_CHOICES = [
  { value: 'dark', label: 'Dark', help: 'Graphite surfaces. The default.' },
  { value: 'light', label: 'Light', help: 'Light grey surfaces for bright rooms.' },
  {
    value: 'high-contrast',
    label: 'High contrast',
    help: 'Black and white with thicker borders and larger controls.',
  },
] as const satisfies readonly { value: ThemeName; label: string; help: string }[];

const isThemeName = (value: string): value is ThemeName =>
  THEME_CHOICES.some((choice) => choice.value === value);

export function AppearanceSettings() {
  const preferences = useAppPreferences();
  const [saveError, setSaveError] = useState<string | undefined>(undefined);

  const chooseTheme = (value: string): void => {
    if (!isThemeName(value)) return;
    setSaveError(undefined);
    saveAppPreferences({ theme: value })
      .then((result) => {
        if (result.status !== 'saved') setSaveError('The theme was not saved.');
      })
      .catch((error: unknown) => {
        setSaveError(error instanceof Error ? error.message : String(error));
      });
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
