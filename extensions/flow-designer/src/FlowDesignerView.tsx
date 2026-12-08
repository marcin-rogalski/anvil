import { useEffect, useMemo, useRef, useState } from 'react';
import { ColumnResizeHandle } from './ColumnResizeHandle';
import type { XYPosition } from '@xyflow/react';
import {
  buildTraceTree,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  IconButton,
  Spinner,
  Tag,
  TraceWaterfall,
  useViewLayout,
} from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { FactDto, Flow, FlowEdge, FlowNode, IpcResponse, Trigger } from '@anvil/sdk';
import { useFacts } from '@anvil/sdk/react';
import { INITIAL_COLUMNS, TOOLBOX_WIDTH } from './designerColumns';
import { messageOf } from './errorMessage';
import {
  addEdge,
  addNode,
  defaultParamsFor,
  groupCapabilities,
  newFlowDocument,
  newNodeId,
  patchNode,
  removeEdge,
  removeNode,
} from './flowEditing';
import type { CapabilityEntry } from './flowEditing';
import { FlowCanvas } from './FlowCanvas';
import { FlowPalette } from './FlowPalette';
import { FlowsHome } from './FlowsHome';
import { InspectorColumn, InspectorToggle } from './InspectorColumn';
import { NodeInspector } from './NodeInspector';
import { ProposalReviewPanel } from './ProposalReviewPanel';
import { factFlowId, runOutcomeText, runStatusLine } from './runFacts';
import { TriggerEditor } from './TriggerEditor';
import { triggerSummary } from './triggerEditing';
import './flowDesigner.css';
import './designerLayout.css';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];

interface OpenFlow {
  readonly flowId: string;
  readonly revisionId: string;
  readonly activeRevisionId: string | undefined;
  readonly readOnly: boolean;
  readonly dirty: boolean;
  readonly flow?: Flow | undefined;
  readonly error?: string | undefined;
}

export function FlowDesignerView() {
  const [listings, setListings] = useState<FlowSummary[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [selectedFlowId, setSelectedFlowId] = useState<string | undefined>(undefined);
  const [columns, changeColumns] = useViewLayout('flow.designer.canvas', INITIAL_COLUMNS);
  const [opened, setOpened] = useState<OpenFlow | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);
  const [capabilities, setCapabilities] = useState<CapabilityEntry[] | undefined>(undefined);
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>(undefined);
  const [triggerEditing, setTriggerEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const [running, setRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<string | undefined>(undefined);
  const [runError, setRunError] = useState<string | undefined>(undefined);
  const [lastTraceId, setLastTraceId] = useState<string | undefined>(undefined);
  const [waterfallOpen, setWaterfallOpen] = useState(false);
  const [proposalReviewOpen, setProposalReviewOpen] = useState(false);
  const activeTraceRef = useRef<string | undefined>(undefined);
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

  // The tab stays mounted, so a flow saved or decided elsewhere, by an agent too, re-reads the list.
  useEffect(
    () =>
      getIpcClient().on('facts.appended', ({ fact }) => {
        if (fact.type.startsWith('flow.') && !fact.type.startsWith('flow.run.')) {
          setRefreshKey((key) => key + 1);
        }
      }),
    [],
  );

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

  // The run's own facts arrive on the bus before its answer does: the started fact names
  // the trace, and every fact of that trace moves the status line until the response lands.
  const runWatchFlowId = running ? opened?.flowId : undefined;
  useEffect(() => {
    if (runWatchFlowId === undefined) return;
    return getIpcClient().on('facts.appended', ({ fact }) => {
      if (activeTraceRef.current === undefined) {
        if (fact.type !== 'flow.run.started' || factFlowId(fact) !== runWatchFlowId) return;
        activeTraceRef.current = fact.traceId;
      } else if (fact.traceId !== activeTraceRef.current) {
        return;
      }
      const line = runStatusLine(fact);
      if (line !== undefined) setRunStatus(line);
    });
  }, [runWatchFlowId]);

  const refresh = (): void => setRefreshKey((key) => key + 1);

  // The head moved — possibly its status too — so the listing is re-read and the flow
  // reopened from the fresh summary rather than patched in place.
  const reopenFlow = async (flowId: string): Promise<void> => {
    const listing = await getIpcClient().invoke('flows.list', {});
    setListings(listing.flows);
    const summary = listing.flows.find((flow) => flow.flowId === flowId);
    if (summary !== undefined) open(summary);
  };

  // The editor opens from a fresh listing: a rename saved from the details moved the head.
  const editFlow = (flowId: string): void => {
    void reopenFlow(flowId).catch((error: unknown) => setLoadError(messageOf(error)));
  };

  const leaveEditor = (): void => {
    resetWorkspace();
    setOpened(undefined);
    refresh();
  };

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

  const resetWorkspace = (): void => {
    setPositions({});
    setSelectedNodeId(undefined);
    setTriggerEditing(false);
    setSaveError(undefined);
    setRunStatus(undefined);
    setRunError(undefined);
    setLastTraceId(undefined);
    setWaterfallOpen(false);
    setProposalReviewOpen(false);
  };

  // The response lands only while it still belongs to the open flow: clicking a second
  // flow before the first document arrives must not paint the first over the second.
  const open = (summary: FlowSummary): void => {
    resetWorkspace();
    setSelectedFlowId(summary.flowId);
    setOpened({
      flowId: summary.flowId,
      revisionId: summary.headRevisionId,
      activeRevisionId: summary.activeRevisionId,
      readOnly: summary.status === 'proposed',
      dirty: false,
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

  // A draft lives only in the workspace until Save writes it; the revision id stands in
  // for the generated flow id, because real revision ids are content hashes and never collide.
  const newFlow = (): void => {
    const document = newFlowDocument(Date.now().toString(36));
    resetWorkspace();
    setOpened({
      flowId: document.id,
      revisionId: document.id,
      activeRevisionId: undefined,
      readOnly: false,
      dirty: false,
      flow: document,
    });
  };

  const canEdit = opened !== undefined && !opened.readOnly && opened.flow !== undefined;

  // Every edit funnels through here: the working document moves, the dirty flag follows.
  const patchWorking = (flow: Flow): void => {
    setOpened((current) => (current === undefined ? current : { ...current, flow, dirty: true }));
  };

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
    patchWorking(addNode(opened.flow, node));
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
    patchWorking(next);
    if (selectedNodeId !== undefined && nodeIds.includes(selectedNodeId)) {
      setSelectedNodeId(undefined);
    }
  };

  const handlePatchNode = (patch: Partial<FlowNode>): void => {
    if (opened?.flow === undefined || selectedNodeId === undefined || !canEdit) return;
    patchWorking(patchNode(opened.flow, selectedNodeId, patch));
  };

  const handleConnectEdge = (edge: FlowEdge): void => {
    if (opened?.flow === undefined || !canEdit) return;
    patchWorking(addEdge(opened.flow, edge));
  };

  const handleRemoveEdges = (edges: readonly FlowEdge[]): void => {
    if (opened?.flow === undefined || !canEdit) return;
    let next = opened.flow;
    for (const edge of edges) {
      next = removeEdge(next, edge);
    }
    patchWorking(next);
  };

  const handlePatchTrigger = (trigger: Trigger): void => {
    if (opened?.flow === undefined || !canEdit) return;
    patchWorking({ ...opened.flow, trigger });
  };

  // The bridge stamps the author: a save from here lands on the active head. A rejection
  // names the gate's own reason and the working document stays exactly as it was.
  const handleSave = async (): Promise<void> => {
    if (opened?.flow === undefined || !canEdit || !opened.dirty || saving) return;
    setSaving(true);
    try {
      const response = await getIpcClient().invoke('flows.save', { flow: opened.flow });
      if (response.status === 'rejected') {
        setSaveError(response.reason ?? 'the save was rejected');
        return;
      }
      setSaveError(undefined);
      if (response.revision !== undefined) {
        const savedRevisionId = response.revision.revisionId;
        setOpened((current) =>
          current === undefined
            ? current
            : { ...current, revisionId: savedRevisionId, dirty: false },
        );
      }
      refresh();
    } catch (error: unknown) {
      setSaveError(messageOf(error));
    } finally {
      setSaving(false);
    }
  };

  // Run now awaits the whole run over the bridge; the status line moves from the bus
  // while it does, and the answer — not the streamed facts — is the final word.
  const handleRunNow = async (): Promise<void> => {
    if (opened === undefined || opened.flow === undefined || opened.readOnly || running) return;
    const flowId = opened.flowId;
    setRunning(true);
    setRunError(undefined);
    setRunStatus('starting the run');
    activeTraceRef.current = undefined;
    try {
      const response = await getIpcClient().invoke('flows.run', { flowId });
      if (response.status === 'rejected') {
        setRunStatus(undefined);
        setRunError(response.reason ?? 'the run was rejected');
        return;
      }
      setRunStatus(runOutcomeText(response.status, response.error, response.reason));
      if (response.traceId !== undefined) {
        setLastTraceId(response.traceId);
        setWaterfallOpen(true);
      }
    } catch (error: unknown) {
      setRunError(messageOf(error));
    } finally {
      setRunning(false);
    }
  };

  // A decision lands before the panel hears of it: close the review, re-read the listing
  // and reopen — the notice is gone once the head is active, and that is the feedback.
  const handleProposalDecided = (): void => {
    if (opened === undefined) return;
    const flowId = opened.flowId;
    setProposalReviewOpen(false);
    void reopenFlow(flowId).catch((error: unknown) => {
      setLoadError(messageOf(error));
    });
  };

  const selectedNode =
    opened?.flow === undefined
      ? undefined
      : opened.flow.nodes.find((node) => node.id === selectedNodeId);

  if (opened === undefined) {
    return (
      <FlowsHome
        listings={listings}
        loadError={loadError}
        selectedFlowId={selectedFlowId}
        columns={columns}
        onSelectFlow={setSelectedFlowId}
        onEditFlow={editFlow}
        onNewFlow={newFlow}
        onRefresh={refresh}
        onChangeColumns={changeColumns}
      />
    );
  }

  return (
    <section className="dl-editor">
      <header className="dl-editor-header">
        <IconButton icon="back" label="All flows" onClick={leaveEditor} />
        <span className="dl-flow-name">{opened.flow?.name ?? ''}</span>
        <div className="dl-editor-header-end">
          {canEdit ? (
            <>
              <Button variant="primary" size="sm" loading={running} onClick={handleRunNow}>
                Run now
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!opened.dirty}
                loading={saving}
                onClick={handleSave}
              >
                Save
              </Button>
            </>
          ) : null}
          <InspectorToggle
            isOpen={columns.isInspectorOpen}
            onToggle={(isInspectorOpen) => changeColumns({ isInspectorOpen })}
          />
        </div>
      </header>
      <div className="dl-editor-body">
        {canEdit && capabilities !== undefined && groups.length > 0 ? (
          <div className="dl-editor-column" style={{ width: columns.toolboxWidthPx }}>
            <div className="dl-editor-column-scroll">
              <section className="designer-section">
                <h3 className="designer-section-title">Toolbox</h3>
                <FlowPalette groups={groups} onAddCapability={(id) => createNode(id, undefined)} />
              </section>
            </div>
            <ColumnResizeHandle
              label="Resize the toolbox"
              edge="end"
              widthPx={columns.toolboxWidthPx}
              {...TOOLBOX_WIDTH}
              onResize={(toolboxWidthPx) => changeColumns({ toolboxWidthPx })}
            />
          </div>
        ) : null}
        <div className="designer-canvas">
          {opened.error !== undefined ? (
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
                  <Button variant="secondary" onClick={() => setProposalReviewOpen(true)}>
                    Review proposal
                  </Button>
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
              {saveError !== undefined ? (
                <p className="designer-action-error" role="alert">
                  {saveError}
                </p>
              ) : null}
              {running || runStatus !== undefined ? (
                <p className="designer-run-status" role="status">
                  <span>{runStatus ?? 'starting the run'}</span>
                  {lastTraceId !== undefined ? (
                    <Button variant="ghost" onClick={() => setWaterfallOpen(true)}>
                      View trace
                    </Button>
                  ) : null}
                </p>
              ) : null}
              {runError !== undefined ? (
                <p className="designer-action-error" role="alert">
                  {runError}
                </p>
              ) : null}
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
        <InspectorColumn
          isOpen={columns.isInspectorOpen}
          widthPx={columns.inspectorWidthPx}
          onResize={(inspectorWidthPx) => changeColumns({ inspectorWidthPx })}
          onClose={() => changeColumns({ isInspectorOpen: false })}
        >
          {canEdit && opened.flow !== undefined && selectedNode !== undefined ? (
            <NodeInspector
              flow={opened.flow}
              node={selectedNode}
              capabilities={capabilities ?? []}
              onPatch={handlePatchNode}
              onRemove={() => handleRemoveNodes([selectedNode.id])}
              onClose={() => setSelectedNodeId(undefined)}
            />
          ) : (
            <EmptyState title="Nothing selected" hint="Select a node to see its settings." />
          )}
        </InspectorColumn>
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
      <Dialog
        open={proposalReviewOpen}
        onClose={() => setProposalReviewOpen(false)}
        title="Proposal review"
        placement="side"
      >
        {opened?.readOnly && opened.flow !== undefined ? (
          <ProposalReviewPanel
            key={`${opened.flowId}:${opened.revisionId}`}
            flowId={opened.flowId}
            proposalRevisionId={opened.revisionId}
            activeRevisionId={opened.activeRevisionId}
            proposal={opened.flow}
            onDecided={handleProposalDecided}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={waterfallOpen && lastTraceId !== undefined}
        onClose={() => setWaterfallOpen(false)}
        title="Trace"
        placement="side"
      >
        {lastTraceId === undefined ? null : <TracePanel key={lastTraceId} traceId={lastTraceId} />}
      </Dialog>
    </section>
  );
}

function TracePanel({ traceId }: { traceId: string }) {
  const { facts, hasMore, loading, error, loadMore } = useFacts({ traceId });
  const [selected, setSelected] = useState<FactDto | undefined>(undefined);
  if (error !== undefined) {
    return <ErrorState title="The trace could not be read" message={error} />;
  }
  if (loading && facts.length === 0) {
    return <Spinner label="Loading the trace" />;
  }
  const tree = buildTraceTree(facts);
  return (
    <div className="designer-trace-panel">
      {tree.length === 0 ? (
        <p className="designer-history-diff-empty">The trace holds no facts.</p>
      ) : null}
      <TraceWaterfall nodes={tree} onSelect={setSelected} />
      {hasMore ? (
        <Button variant="secondary" onClick={loadMore}>
          Show more
        </Button>
      ) : null}
      {selected === undefined ? null : (
        <div className="designer-trace-fact">
          <p className="designer-trace-fact-head">
            {selected.type} · {selected.source} · {selected.time}
          </p>
          <pre className="designer-trace-payload">
            {selected.payload === undefined ? '' : JSON.stringify(selected.payload, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
