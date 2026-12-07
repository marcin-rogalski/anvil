import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, ErrorState, Input, Select, Spinner, Tag } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { Flow, IpcResponse } from '@anvil/sdk';
import { filterFlows } from './canvasLayout';
import type { FlowStatusFilter } from './canvasLayout';
import { FlowCanvas } from './FlowCanvas';
import './flowDesigner.css';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];

const statusTone: Record<FlowSummary['status'], 'success' | 'accent' | 'neutral'> = {
  active: 'success',
  proposed: 'accent',
  inactive: 'neutral',
};

interface OpenFlow {
  readonly flowId: string;
  readonly revisionId: string;
  readonly readOnly: boolean;
  readonly flow?: Flow | undefined;
  readonly error?: string | undefined;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function FlowDesignerView() {
  const [listings, setListings] = useState<FlowSummary[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<FlowStatusFilter>('all');
  const [opened, setOpened] = useState<OpenFlow | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey only re-triggers the fetch; nothing in the body reads it
  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('flows.list', {})
      .then((response) => {
        if (live) setListings(response.flows);
      })
      .catch((error: unknown) => {
        if (live) setLoadError(messageOf(error));
      });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  const refresh = (): void => setRefreshKey((key) => key + 1);

  const visible = useMemo(
    () => (listings === undefined ? [] : filterFlows(listings, { search, status })),
    [listings, search, status],
  );

  // The response lands only while it still belongs to the open flow: clicking a second
  // flow before the first document arrives must not paint the first over the second.
  const open = (summary: FlowSummary): void => {
    setOpened({
      flowId: summary.flowId,
      revisionId: summary.headRevisionId,
      readOnly: summary.status === 'proposed',
    });
    getIpcClient()
      .invoke('flows.getRevision', { revisionId: summary.headRevisionId })
      .then((response) => {
        setOpened((current) =>
          current?.revisionId === summary.headRevisionId
            ? response.status === 'ok' && response.revision !== undefined
              ? { ...current, flow: response.revision.content }
              : {
                  ...current,
                  error: response.reason ?? 'the revision is no longer in the store',
                }
            : current,
        );
      })
      .catch((error: unknown) => {
        const message = messageOf(error);
        setOpened((current) =>
          current?.revisionId === summary.headRevisionId ? { ...current, error: message } : current,
        );
      });
  };

  return (
    <section className="designer-view">
      <aside className="designer-sidebar">
        <div className="designer-sidebar-header">
          <h2 className="designer-heading">Flow designer</h2>
          <Button variant="secondary" onClick={refresh}>
            Refresh
          </Button>
        </div>
        <div className="designer-filters">
          <Input
            label="Search"
            type="search"
            placeholder="Name or id"
            value={search}
            onChange={setSearch}
          />
          <Select
            label="Status"
            value={status}
            onChange={(value) => setStatus(value as FlowStatusFilter)}
            options={[
              { value: 'all', label: 'All' },
              { value: 'active', label: 'Active' },
              { value: 'proposed', label: 'Proposed' },
              { value: 'inactive', label: 'Inactive' },
            ]}
          />
        </div>
        {loadError !== undefined ? (
          <ErrorState title="The flow list could not be read" message={loadError} />
        ) : listings === undefined ? (
          <Spinner label="Loading flows" />
        ) : visible.length === 0 ? (
          <EmptyState
            title={listings.length === 0 ? 'No flows yet' : 'No flows match'}
            hint={
              listings.length === 0
                ? 'A saved flow appears here; an agent save arrives as a proposal until a human activates it.'
                : 'Widen the search or the status filter.'
            }
          />
        ) : (
          <ul className="designer-flow-list" aria-label="Flows">
            {visible.map((flow) => (
              <li key={flow.flowId}>
                <button
                  type="button"
                  className={
                    opened?.flowId === flow.flowId ? 'designer-flow is-open' : 'designer-flow'
                  }
                  aria-current={opened?.flowId === flow.flowId ? 'true' : undefined}
                  onClick={() => open(flow)}
                >
                  <span className="designer-flow-name">{flow.name}</span>
                  <span className="designer-flow-meta">
                    <Tag tone={statusTone[flow.status]}>{flow.status}</Tag>
                    <span className="designer-mono">{flow.flowId}</span>
                    <span className="designer-flow-trigger">{flow.triggerKind}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="designer-canvas">
        {opened === undefined ? (
          <EmptyState title="No flow open" hint="Pick a flow from the list to see its graph." />
        ) : opened.error !== undefined ? (
          <ErrorState
            title={`The flow "${opened.flowId}" could not be opened`}
            message={opened.error}
          />
        ) : opened.flow === undefined ? (
          <Spinner label="Loading the flow document" />
        ) : (
          <>
            {opened.readOnly ? (
              <p className="designer-notice" role="status">
                <Tag tone="accent">proposed</Tag> The head is an agent proposal — this shows the
                document as proposed; it fires only once a human activates it.
              </p>
            ) : null}
            <FlowCanvas flow={opened.flow} />
          </>
        )}
      </div>
    </section>
  );
}
