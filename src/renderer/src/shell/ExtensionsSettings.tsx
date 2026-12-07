import { useState } from 'react';
import { Button, EmptyState, ExpandableRow, SettingsGroup, Tag } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import { ExtensionListingGate } from './ExtensionListingGate';
import { ExtensionSettingsDetail } from './ExtensionSettingsDetail';
import { extensionStatusTone, statusFrom } from './extensionStatus';
import { toExtensionSettingsRoute } from './settingsSections';
import { type ExtensionEntry, toMessage, useExtensionListing } from './useExtensionListing';
import './extensions.css';

function getHelpFromEntry(entry: ExtensionEntry): string {
  return [
    entry.version === undefined ? undefined : `Version ${entry.version}.`,
    entry.isFirstParty ? 'First party.' : 'Dropped in.',
    entry.invalidReason,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
}

export function ExtensionsSettings({
  extensionId,
  onNavigate,
}: {
  extensionId: string | undefined;
  onNavigate: (route: string) => void;
}) {
  return extensionId === undefined ? (
    <ExtensionsList onNavigate={onNavigate} />
  ) : (
    <ExtensionSettingsDetail extensionId={extensionId} onNavigate={onNavigate} />
  );
}

function ExtensionsList({ onNavigate }: { onNavigate: (route: string) => void }) {
  const { state, refresh } = useExtensionListing();
  const [actionError, setActionError] = useState<string | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);

  const approve = (entry: ExtensionEntry): void => {
    setBusyId(entry.extensionId);
    setActionError(undefined);
    getIpcClient()
      .invoke('extensions.approve', {
        extensionId: entry.extensionId,
        directory: entry.directory,
      })
      .then((response) => {
        if (response.status === 'rejected') {
          setActionError(`${entry.extensionId}: ${response.reason ?? 'rejected'}`);
        }
      })
      .catch((error: unknown) => setActionError(`${entry.extensionId}: ${toMessage(error)}`))
      .finally(() => {
        setBusyId(undefined);
        refresh();
      });
  };

  return (
    <ExtensionListingGate state={state} onRetry={refresh}>
      {(entries) => (
        <>
          {actionError === undefined ? null : (
            <p className="extensions-action-error" role="alert">
              {actionError}
            </p>
          )}
          {entries.length === 0 ? (
            <EmptyState
              title="No extensions installed"
              hint="First-party extensions ship with the app; drop others into the external root."
            />
          ) : (
            <SettingsGroup>
              {entries.map((entry) => {
                const status = statusFrom(entry);
                const isBusy = busyId === entry.extensionId;
                return (
                  <ExpandableRow
                    key={entry.extensionId}
                    title={<span className="extensions-mono">{entry.extensionId}</span>}
                    description={getHelpFromEntry(entry)}
                    meta={<Tag tone={extensionStatusTone[status]}>{status}</Tag>}
                    actions={
                      <>
                        {status === 'pending' ? (
                          <Button variant="primary" loading={isBusy} onClick={() => approve(entry)}>
                            Approve
                          </Button>
                        ) : null}
                        {status === 'approved' ? (
                          <Button
                            variant="secondary"
                            loading={isBusy}
                            onClick={() => approve(entry)}
                          >
                            Re-approve
                          </Button>
                        ) : null}
                        {status === 'invalid' ? null : (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onNavigate(toExtensionSettingsRoute(entry.extensionId))}
                          >
                            Configure
                          </Button>
                        )}
                      </>
                    }
                  />
                );
              })}
            </SettingsGroup>
          )}
        </>
      )}
    </ExtensionListingGate>
  );
}
