import { useState } from 'react';
import { SettingsGroup, SettingsRow, Select, Toggle, type SelectOption } from '@anvil/ui';
import { saveAppPreferences, useAppPreferences } from './appPreferences';

const NEVER_VALUE = 'never';

const EXPIRY_OPTIONS: readonly SelectOption[] = [
  { value: '60', label: '1 hour' },
  { value: '1440', label: '24 hours' },
  { value: '10080', label: '7 days' },
  { value: NEVER_VALUE, label: 'Never' },
];

const toExpiryValue = (minutes: number | null): string =>
  minutes === null ? NEVER_VALUE : String(minutes);

const toExpiryMinutes = (value: string): number | null =>
  value === NEVER_VALUE ? null : Number(value);

function listExpiryOptions(minutes: number | null): readonly SelectOption[] {
  const value = toExpiryValue(minutes);
  if (EXPIRY_OPTIONS.some((option) => option.value === value)) return EXPIRY_OPTIONS;
  return [...EXPIRY_OPTIONS, { value, label: `${minutes} minutes` }];
}

export function ApprovalsSettings() {
  const preferences = useAppPreferences();
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const expiryMinutes = preferences === undefined ? 60 : preferences.approvalExpiryMinutes;

  const save = (changes: Parameters<typeof saveAppPreferences>[0], failure: string): void => {
    setSaveError(undefined);
    saveAppPreferences(changes)
      .then((result) => {
        if (result.status !== 'saved') setSaveError(failure);
      })
      .catch((error: unknown) => {
        setSaveError(error instanceof Error ? error.message : String(error));
      });
  };

  return (
    <SettingsGroup>
      <SettingsRow
        label="Show a prompt in the window"
        help="The prompt appears over any surface. The menu bar icon marks waiting approvals either way."
        control={
          <Toggle
            ariaLabel="Show a prompt in the window"
            checked={preferences?.showApprovalPrompt ?? true}
            onChange={(checked) =>
              save({ showApprovalPrompt: checked }, 'The prompt setting was not saved.')
            }
          />
        }
      />
      <SettingsRow
        label="Expire a waiting request after"
        help="An expired request is recorded and never runs."
        control={
          <Select
            ariaLabel="Expire a waiting request after"
            value={toExpiryValue(expiryMinutes)}
            options={listExpiryOptions(expiryMinutes)}
            onChange={(value) =>
              save({ approvalExpiryMinutes: toExpiryMinutes(value) }, 'The expiry was not saved.')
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
