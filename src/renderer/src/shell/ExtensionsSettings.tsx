import { useState } from 'react';
import { Button, EmptyState, ExpandableRow, SettingsGroup, Tag, Toggle } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import { ExtensionListingGate } from './ExtensionListingGate';
import { extensionStatusTone, statusFrom } from './extensionStatus';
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

export function ExtensionsSettings() {
  const { state, refresh } = useExtensionListing();
  const [actionError, setActionError] = useState<string | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);

  const act = (
    entry: ExtensionEntry,
    call: () => Promise<{ status: string; reason?: string | undefined }>,
  ): void => {
    setBusyId(entry.extensionId);
    setActionError(undefined);
    call()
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
                          <Button
                            variant="primary"
                            loading={isBusy}
                            onClick={() =>
                              act(entry, () =>
                                getIpcClient().invoke('extensions.approve', {
                                  extensionId: entry.extensionId,
                                  directory: entry.directory,
                                }),
                              )
                            }
                          >
                            Approve
                          </Button>
                        ) : null}
                        {status === 'pending' || status === 'invalid' ? null : (
                          <>
                            <Toggle
                              ariaLabel={`Switch ${entry.extensionId} on or off`}
                              checked={entry.enabled}
                              disabled={isBusy}
                              onChange={(enabled) =>
                                act(entry, () =>
                                  getIpcClient().invoke('extensions.set-enabled', {
                                    extensionId: entry.extensionId,
                                    directory: entry.directory,
                                    enabled,
                                  }),
                                )
                              }
                            />
                            <Button
                              variant="danger"
                              size="sm"
                              loading={isBusy}
                              onClick={() =>
                                act(entry, () =>
                                  getIpcClient().invoke('extensions.revoke', {
                                    extensionId: entry.extensionId,
                                  }),
                                )
                              }
                            >
                              Revoke
                            </Button>
                          </>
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
