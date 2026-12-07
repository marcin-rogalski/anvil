import { useEffect, useMemo, useState } from 'react';
import type { XYPosition } from '@xyflow/react';
import { Button, Dialog, EmptyState, ErrorState, Input, Select, Spinner, Tag } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { Flow, FlowEdge, FlowNode, IpcResponse, Trigger } from '@anvil/sdk';
import { filterFlows } from './canvasLayout';
import type { FlowStatusFilter } from './canvasLayout';
import {
  addEdge,
  addNode,
  defaultParamsFor,
  groupCapabilities,
  newNodeId,
  patchNode,
  removeEdge,
  removeNode,
} from './flowEditing';
import type { CapabilityEntry } from './flowEditing';
import { FlowCanvas } from './FlowCanvas';
import { FlowPalette } from './FlowPalette';
import { NodeInspector } from './NodeInspector';
import { TriggerEditor } from './TriggerEditor';
import { triggerSummary } from './triggerEditing';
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
  const [capabilities, setCapabilities] = useState<CapabilityEntry[] | undefined>(undefined);
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>(undefined);
  const [triggerEditing, setTriggerEditing] = useState(false);
  // Placements the canvas should honour: a drop's position, until a drag or the derived
  // layout takes over. Ephemeral by design — the document carries no positions.
  const [positions, setPositions] = useState<Readonly<Record<string, XYPosition>>>({});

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

  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('capabilities.list', {})
      .then((response) => {
        if (live) setCapabilities(response.capabilities);
      })
      .catch(() => {
        // Without the registry the palette stays hidden; the graph still opens.
      });
    return () => {
      live = false;
    };
  }, []);

  const refresh = (): void => setRefreshKey((key) => key + 1);

  const visible = useMemo(
    () => (listings === undefined ? [] : filterFlows(listings, { search, status })),
    [listings, search, status],
  );

  const groups = useMemo(
    () => (capabilities === undefined ? [] : groupCapabilities(capabilities)),
    [capabilities],
  );

  const schemas = useMemo(
    () =>
      new Map(
        (capabilities ?? []).map((capability) => [
          capability.id,
          { input: capability.inputSchema, output: capability.outputSchema },
        ]),
      ),
    [capabilities],
  );

  // The response lands only while it still belongs to the open flow: clicking a second
  // flow before the first document arrives must not paint the first over the second.
  const open = (summary: FlowSummary): void => {
    setPositions({});
    setSelectedNodeId(undefined);
    setTriggerEditing(false);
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

  const canEdit = opened !== undefined && !opened.readOnly && opened.flow !== undefined;

  const createNode = (capabilityId: string, position: XYPosition | undefined): void => {
    if (opened?.flow === undefined) return;
    const entry = capabilities?.find((capability) => capability.id === capabilityId);
    if (entry === undefined) return;
    const id = newNodeId(opened.flow, capabilityId);
    const node: FlowNode = {
      id,
      capability: capabilityId,
      params: defaultParamsFor(entry.inputSchema),
    };
    setOpened({ ...opened, flow: addNode(opened.flow, node) });
    if (position !== undefined) {
      setPositions((current) => ({ ...current, [id]: position }));
    }
    setSelectedNodeId(id);
  };

  const handleRemoveNodes = (nodeIds: readonly string[]): void => {
    if (opened?.flow === undefined || !canEdit) return;
    let next = opened.flow;
    for (const nodeId of nodeIds) {
      next = removeNode(next, nodeId);
    }
    setOpened({ ...opened, flow: next });
    if (selectedNodeId !== undefined && nodeIds.includes(selectedNodeId)) {
      setSelectedNodeId(undefined);
    }
  };

  const handlePatchNode = (patch: Partial<FlowNode>): void => {
    if (opened?.flow === undefined || selectedNodeId === undefined || !canEdit) return;
    setOpened({ ...opened, flow: patchNode(opened.flow, selectedNodeId, patch) });
  };

  const handleConnectEdge = (edge: FlowEdge): void => {
    if (opened?.flow === undefined || !canEdit) return;
    setOpened({ ...opened, flow: addEdge(opened.flow, edge) });
  };

  const handleRemoveEdges = (edges: readonly FlowEdge[]): void => {
    if (opened?.flow === undefined || !canEdit) return;
    let next = opened.flow;
    for (const edge of edges) {
      next = removeEdge(next, edge);
    }
    setOpened({ ...opened, flow: next });
  };

  const handlePatchTrigger = (trigger: Trigger): void => {
    if (opened?.flow === undefined || !canEdit) return;
    setOpened({ ...opened, flow: { ...opened.flow, trigger } });
  };

  const selectedNode =
    opened?.flow === undefined
      ? undefined
      : opened.flow.nodes.find((node) => node.id === selectedNodeId);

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
        {canEdit && capabilities !== undefined && groups.length > 0 ? (
          <section className="designer-section">
            <h3 className="designer-section-title">Palette</h3>
            <FlowPalette groups={groups} onAddCapability={(id) => createNode(id, undefined)} />
          </section>
        ) : null}
      </aside>
      <div className="designer-main">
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
              <div className="designer-trigger-bar">
                <Tag tone="neutral">{opened.flow.trigger.kind}</Tag>
                <span className="designer-trigger-summary">
                  {triggerSummary(opened.flow.trigger)}
                </span>
                {canEdit ? (
                  <Button variant="secondary" onClick={() => setTriggerEditing(true)}>
                    Edit trigger
                  </Button>
                ) : null}
              </div>
              <FlowCanvas
                key={opened.revisionId}
                flow={opened.flow}
                positions={positions}
                schemas={schemas}
                canEdit={canEdit}
                selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId}
                onDropCapability={(capabilityId, position) => createNode(capabilityId, position)}
                onRemoveNodes={handleRemoveNodes}
                onConnectEdge={handleConnectEdge}
                onRemoveEdges={handleRemoveEdges}
              />
            </>
          )}
        </div>
        {canEdit && opened?.flow !== undefined && selectedNode !== undefined ? (
          <NodeInspector
            flow={opened.flow}
            node={selectedNode}
            capabilities={capabilities ?? []}
            onPatch={handlePatchNode}
            onRemove={() => handleRemoveNodes([selectedNode.id])}
            onClose={() => setSelectedNodeId(undefined)}
          />
        ) : null}
      </div>
      <Dialog
        open={triggerEditing}
        onClose={() => setTriggerEditing(false)}
        title="Trigger"
        placement="side"
      >
        {opened?.flow === undefined ? null : (
          <TriggerEditor trigger={opened.flow.trigger} onChange={handlePatchTrigger} />
        )}
      </Dialog>
    </section>
  );
}
