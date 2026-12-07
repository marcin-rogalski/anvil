import { useState } from 'react';
import { Button, ErrorState, SettingsDangerZone, SettingsRow } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import { ExtensionListingGate } from './ExtensionListingGate';
import { SettingsForm } from './SettingsForm';
import { toSettingsRoute } from './settingsSections';
import { toMessage, useExtensionListing } from './useExtensionListing';
import './extensions.css';

export function ExtensionSettingsDetail({
  extensionId,
  onNavigate,
}: {
  extensionId: string;
  onNavigate: (route: string) => void;
}) {
  const { state, refresh } = useExtensionListing();
  const [revokeError, setRevokeError] = useState<string | undefined>(undefined);
  const [isRevoking, setIsRevoking] = useState(false);
  const goToList = (): void => onNavigate(toSettingsRoute('extensions'));

  const revoke = (): void => {
    setIsRevoking(true);
    setRevokeError(undefined);
    getIpcClient()
      .invoke('extensions.revoke', { extensionId })
      .then(goToList)
      .catch((error: unknown) => {
        setRevokeError(`${extensionId}: ${toMessage(error)}`);
        setIsRevoking(false);
      });
  };

  return (
    <ExtensionListingGate state={state} onRetry={refresh}>
      {(entries) =>
        entries.some((entry) => entry.extensionId === extensionId) ? (
          <>
            <SettingsForm key={extensionId} extensionId={extensionId} onSaved={goToList} />
            {revokeError === undefined ? null : (
              <p className="extensions-action-error" role="alert">
                {revokeError}
              </p>
            )}
            <SettingsDangerZone>
              <SettingsRow
                label="Revoke approval"
                help="Unloads the extension now. It stays on disk and asks for approval again on the next start."
                control={
                  <Button variant="danger" loading={isRevoking} onClick={revoke}>
                    {`Revoke ${extensionId}`}
                  </Button>
                }
              />
            </SettingsDangerZone>
          </>
        ) : (
          <ErrorState
            title="This extension is not installed"
            message={`No extension is listed as ${extensionId}.`}
          />
        )
      }
    </ExtensionListingGate>
  );
}
