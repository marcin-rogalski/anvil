import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, Spinner, Table, Tag, type TableColumn } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';
import { extensionStatusTone, statusFrom } from './extensionStatus';

type ExtensionEntry = IpcResponse<'extensions.list'>['extensions'][number];

const columns: readonly TableColumn<ExtensionEntry>[] = [
  { header: 'Extension', render: (entry) => <code>{entry.extensionId}</code> },
  { header: 'Version', render: (entry) => entry.version ?? '–' },
  {
    header: 'State',
    render: (entry) => {
      const status = statusFrom(entry);
      return <Tag tone={extensionStatusTone[status]}>{status}</Tag>;
    },
  },
];

// Read-only on purpose: approving and revoking stay in settings, behind the gear.
export function ExtensionRegistryPanel() {
  const [listing, setListing] = useState<ExtensionEntry[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('extensions.list', {})
      .then((response) => {
        if (live) setListing(response.extensions);
      })
      .catch((error: unknown) => {
        if (live) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      live = false;
    };
  }, []);

  if (loadError !== undefined) {
    return <ErrorState title="The registry could not load" message={loadError} />;
  }
  if (listing === undefined) return <Spinner label="Loading the registry" />;
  if (listing.length === 0) {
    return (
      <EmptyState
        title="No extensions installed"
        hint="Drop an extension folder into the extensions directory."
      />
    );
  }
  return (
    <Table
      ariaLabel="Extension registry"
      columns={columns}
      rows={listing}
      rowKey={(entry) => entry.extensionId}
    />
  );
}
