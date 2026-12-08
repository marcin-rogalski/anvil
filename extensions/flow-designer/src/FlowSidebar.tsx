import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, ErrorState, Input, Select, Spinner } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';
import { filterFlows } from './canvasLayout';
import type { FlowStatusFilter } from './canvasLayout';
import {
  requestListRefresh,
  requestNewFlow,
  selectFlow,
  useSelectedFlowId,
} from './designerSelection';
import { messageOf } from './errorMessage';
import { FlowDetailsModal } from './FlowDetailsModal';
import { FlowList } from './FlowList';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];

/** The shell's left menu for the designer: the list, its filters, and the details modal. */
export function FlowSidebar() {
  const selectedFlowId = useSelectedFlowId();
  const [listings, setListings] = useState<FlowSummary[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<FlowStatusFilter>('all');
  const [detailsFlowId, setDetailsFlowId] = useState<string | undefined>(undefined);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey only re-triggers the fetch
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

  useEffect(
    () =>
      getIpcClient().on('facts.appended', ({ fact }) => {
        if (fact.type.startsWith('flow.') && !fact.type.startsWith('flow.run.')) {
          setRefreshKey((key) => key + 1);
        }
      }),
    [],
  );

  const visible = useMemo(
    () => (listings === undefined ? [] : filterFlows(listings, { search, status })),
    [listings, search, status],
  );
  const details = listings?.find((flow) => flow.flowId === detailsFlowId);

  return (
    <div className="dl-sidebar">
      <div className="dl-sidebar-head">
        <Button variant="primary" size="sm" onClick={requestNewFlow}>
          New flow
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setRefreshKey((key) => key + 1);
            requestListRefresh();
          }}
        >
          Refresh
        </Button>
      </div>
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
        <FlowList
          flows={visible}
          selectedFlowId={selectedFlowId}
          onSelectFlow={selectFlow}
          onEditDetails={setDetailsFlowId}
        />
      )}
      {details === undefined ? null : (
        <FlowDetailsModal summary={details} onClose={() => setDetailsFlowId(undefined)} />
      )}
    </div>
  );
}
