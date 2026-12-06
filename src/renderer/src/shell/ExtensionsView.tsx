import { useEffect, useState } from 'react';
import { Button, Dialog, EmptyState, ErrorState, Spinner, Table, Tag } from '@anvil/ui';
import type { TagTone } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';
import { statusFrom } from './extensionStatus';
import type { ExtensionStatus } from './extensionStatus';
import { SettingsForm } from './SettingsForm';
import './extensions.css';

type ExtensionEntry = IpcResponse<'extensions.list'>['extensions'][number];
type FlowEntry = IpcResponse<'flows.list'>['flows'][number];

const statusTone: Record<ExtensionStatus, TagTone> = {
  active: 'success',
  approved: 'accent',
  pending: 'neutral',
  invalid: 'danger',
};

const flowTone: Record<FlowEntry['status'], TagTone> = {
  active: 'success',
  proposed: 'accent',
  inactive: 'neutral',
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function ExtensionsView() {
  const [listing, setListing] = useState<ExtensionEntry[] | undefined>(undefined);
  const [flows, setFlows] = useState<FlowEntry[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [actionError, setActionError] = useState<string | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [settingsFor, setSettingsFor] = useState<ExtensionEntry | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey only re-triggers the fetch; nothing in the body reads it
  useEffect(() => {
    let live = true;
    const client = getIpcClient();
    Promise.all([client.invoke('extensions.list', {}), client.invoke('flows.list', {})])
      .then(([extensions, flowsResponse]) => {
        if (!live) return;
        setListing(extensions.extensions);
        setFlows(flowsResponse.flows);
      })
      .catch((error: unknown) => {
        if (live) setLoadError(messageOf(error));
      });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  const refresh = (): void => setRefreshKey((key) => key + 1);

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
      .catch((error: unknown) => setActionError(`${entry.extensionId}: ${messageOf(error)}`))
      .finally(() => {
        setBusyId(undefined);
        refresh();
      });
  };

  const revoke = (entry: ExtensionEntry): void => {
    setBusyId(entry.extensionId);
    setActionError(undefined);
    getIpcClient()
      .invoke('extensions.revoke', { extensionId: entry.extensionId })
      .catch((error: unknown) => setActionError(`${entry.extensionId}: ${messageOf(error)}`))
      .finally(() => {
        setBusyId(undefined);
        refresh();
      });
  };

  const columns = [
    {
      header: 'Extension',
      render: (entry: ExtensionEntry) => (
        <span className="extensions-mono">{entry.extensionId}</span>
      ),
    },
    { header: 'Version', render: (entry: ExtensionEntry) => entry.version ?? '—' },
    {
      header: 'Status',
      render: (entry: ExtensionEntry) => {
        const status = statusFrom(entry);
        return (
          <span className="extensions-status">
            <Tag tone={statusTone[status]}>{status}</Tag>
            {entry.invalidReason === undefined ? null : (
              <span className="extensions-reason">{entry.invalidReason}</span>
            )}
          </span>
        );
      },
    },
    {
      header: 'Actions',
      render: (entry: ExtensionEntry) => {
        const status = statusFrom(entry);
        const busy = busyId === entry.extensionId;
        return (
          <span className="extensions-actions">
            {status === 'pending' ? (
              <Button variant="primary" loading={busy} onClick={() => approve(entry)}>
                Approve
              </Button>
            ) : null}
            {status === 'approved' ? (
              <Button variant="secondary" loading={busy} onClick={() => approve(entry)}>
                Re-approve
              </Button>
            ) : null}
            {status === 'active' ? (
              <Button variant="ghost" onClick={() => setSettingsFor(entry)}>
                Settings
              </Button>
            ) : null}
            {status === 'pending' || status === 'approved' || status === 'active' ? (
              <Button variant="danger" loading={busy} onClick={() => revoke(entry)}>
                Revoke
              </Button>
            ) : null}
          </span>
        );
      },
    },
  ];

  const flowColumns = [
    { header: 'Flow', render: (flow: FlowEntry) => flow.name },
    { header: 'Trigger', render: (flow: FlowEntry) => flow.triggerKind },
    {
      header: 'Status',
      render: (flow: FlowEntry) => <Tag tone={flowTone[flow.status]}>{flow.status}</Tag>,
    },
  ];

  return (
    <section className="extensions-view">
      <div className="extensions-header">
        <h2 className="extensions-heading">Extensions</h2>
        <Button variant="secondary" onClick={refresh}>
          Refresh
        </Button>
      </div>
      {loadError !== undefined ? (
        <div className="extensions-state">
          <ErrorState title="The extension list could not be read" message={loadError} />
          <Button variant="secondary" onClick={refresh}>
            Try again
          </Button>
        </div>
      ) : listing === undefined || flows === undefined ? (
        <div className="extensions-state">
          <Spinner label="Loading extensions" />
        </div>
      ) : (
        <>
          {actionError === undefined ? null : (
            <p className="extensions-action-error" role="alert">
              {actionError}
            </p>
          )}
          {listing.length === 0 ? (
            <EmptyState
              title="No extensions installed"
              hint="First-party extensions ship with the app; drop others into the external root."
            />
          ) : (
            <Table
              columns={columns}
              rows={listing}
              rowKey={(entry) => entry.extensionId}
              ariaLabel="Extensions"
            />
          )}
          <h3 className="extensions-heading">Flows</h3>
          {flows.length === 0 ? (
            <p className="extensions-empty">No flows are saved yet.</p>
          ) : (
            <Table
              columns={flowColumns}
              rows={flows}
              rowKey={(flow) => flow.flowId}
              ariaLabel="Flows"
            />
          )}
        </>
      )}
      <Dialog
        open={settingsFor !== undefined}
        onClose={() => setSettingsFor(undefined)}
        title={settingsFor === undefined ? 'Settings' : `${settingsFor.extensionId} settings`}
        placement="side"
      >
        {settingsFor === undefined ? null : (
          <SettingsForm
            key={settingsFor.extensionId}
            extensionId={settingsFor.extensionId}
            onSaved={() => setSettingsFor(undefined)}
          />
        )}
      </Dialog>
    </section>
  );
}
