import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, ErrorState, Input, Select, Spinner } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { Flow, IpcResponse } from '@anvil/sdk';
import { filterFlows } from './canvasLayout';
import type { FlowStatusFilter } from './canvasLayout';
import type { DesignerColumns } from './designerColumns';
import { messageOf } from './errorMessage';
import { FlowDetails } from './FlowDetails';
import { setFlowDetails } from './flowEditing';
import type { FlowDetailsChange } from './flowEditing';
import { FlowList } from './FlowList';
import { InspectorColumn, InspectorToggle } from './InspectorColumn';
import { describeTrigger } from './triggerEditing';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];

interface HeadDocument {
  readonly revisionId: string;
  readonly flow?: Flow | undefined;
}

interface DetailsError {
  readonly flowId: string;
  readonly message: string;
}

export function FlowsHome({
  listings,
  loadError,
  selectedFlowId,
  columns,
  onSelectFlow,
  onEditFlow,
  onNewFlow,
  onRefresh,
  onChangeColumns,
}: {
  listings: readonly FlowSummary[] | undefined;
  loadError: string | undefined;
  selectedFlowId: string | undefined;
  columns: DesignerColumns;
  onSelectFlow: (flowId: string) => void;
  onEditFlow: (flowId: string) => void;
  onNewFlow: () => void;
  onRefresh: () => void;
  onChangeColumns: (change: Partial<DesignerColumns>) => void;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<FlowStatusFilter>('all');
  const [head, setHead] = useState<HeadDocument | undefined>(undefined);
  const [detailsError, setDetailsError] = useState<DetailsError | undefined>(undefined);
  const pendingSave = useRef<Promise<void> | undefined>(undefined);

  const visible = useMemo(
    () => (listings === undefined ? [] : filterFlows(listings, { search, status })),
    [listings, search, status],
  );
  const selected = visible.find((flow) => flow.flowId === selectedFlowId) ?? visible[0];
  const headRevisionId = selected?.headRevisionId;

  useEffect(() => {
    if (headRevisionId === undefined) return;
    let live = true;
    getIpcClient()
      .invoke('flows.getRevision', { revisionId: headRevisionId })
      .then((response) => {
        if (live) setHead({ revisionId: headRevisionId, flow: response.revision?.content });
      })
      .catch(() => {
        // Unread, the details still show the listing; only the trigger summary waits.
        if (live) setHead({ revisionId: headRevisionId });
      });
    return () => {
      live = false;
    };
  }, [headRevisionId]);

  const headFlow = head?.revisionId === headRevisionId ? head?.flow : undefined;

  const saveDetails = (flowId: string, change: FlowDetailsChange): void => {
    if (headFlow === undefined) return;
    const save = getIpcClient()
      .invoke('flows.save', { flow: setFlowDetails(headFlow, change) })
      .then((response) => {
        if (response.status === 'rejected') {
          setDetailsError({ flowId, message: response.reason ?? 'the save was rejected' });
          return;
        }
        setDetailsError(undefined);
        onRefresh();
      })
      .catch((error: unknown) => setDetailsError({ flowId, message: messageOf(error) }));
    pendingSave.current = save;
  };

  // A rename still in flight would open the editor on the revision before it.
  const editFlow = (flowId: string): void => {
    void (pendingSave.current ?? Promise.resolve()).then(() => onEditFlow(flowId));
  };

  return (
    <section className="dl-editor" aria-label="All flows">
      <header className="dl-editor-header">
        <h2 className="designer-heading">Flows</h2>
        <div className="dl-editor-header-end">
          <Button variant="primary" size="sm" onClick={onNewFlow}>
            New flow
          </Button>
          <Button variant="secondary" size="sm" onClick={onRefresh}>
            Refresh
          </Button>
          <InspectorToggle
            isOpen={columns.isInspectorOpen}
            onToggle={(isInspectorOpen) => onChangeColumns({ isInspectorOpen })}
          />
        </div>
      </header>
      <div className="dl-editor-body">
        <div className="dl-home-list">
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
            <FlowList
              flows={visible}
              selectedFlowId={selected?.flowId}
              onSelectFlow={onSelectFlow}
              onEditFlow={editFlow}
            />
          )}
        </div>
        <InspectorColumn
          isOpen={columns.isInspectorOpen}
          widthPx={columns.inspectorWidthPx}
          onResize={(inspectorWidthPx) => onChangeColumns({ inspectorWidthPx })}
          onClose={() => onChangeColumns({ isInspectorOpen: false })}
        >
          {selected === undefined ? (
            <EmptyState title="No flow selected" hint="Select a flow to see its details." />
          ) : (
            <FlowDetails
              key={`${selected.flowId}:${selected.headRevisionId}`}
              flow={selected}
              triggerText={headFlow === undefined ? undefined : describeTrigger(headFlow.trigger)}
              isEditable={selected.status !== 'proposed' && headFlow !== undefined}
              saveError={
                detailsError?.flowId === selected.flowId ? detailsError.message : undefined
              }
              onEdit={() => editFlow(selected.flowId)}
              onSaveDetails={(change) => saveDetails(selected.flowId, change)}
            />
          )}
        </InspectorColumn>
      </div>
    </section>
  );
}
