import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { XYPosition } from '@xyflow/react';
import {
  buildTraceTree,
  Button,
  CanvasSurface,
  Drawer,
  EmptyState,
  ErrorState,
  FloatingPanel,
  Spinner,
  Tag,
  TraceWaterfall,
  useViewLayout,
} from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { FactDto, Flow, FlowEdge, FlowNode, IpcResponse, Trigger } from '@anvil/sdk';
import { useFacts } from '@anvil/sdk/react';
import { DesignerSidePanel } from './DesignerSidePanel';
import { calculatePanelClearance, INITIAL_COLUMNS } from './designerColumns';
import { useListRefreshRequests, useNewFlowRequests, useSelectedFlowId } from './designerSelection';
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
  setFlowDetails,
} from './flowEditing';
import type { CapabilityEntry } from './flowEditing';
import { CanvasDropContext, CanvasDropZone } from './canvas/canvasDrop';
import { DesignPalette } from './canvas/DesignPalette';
import { TriggerInspector } from './canvas/TriggerInspector';
import { TRIGGER_NODE_ID } from './canvasLayout';
import type { ArrangeDirection } from './canvasLayout';
import { FlowCanvas } from './FlowCanvas';
import { FlowSidebar } from './FlowSidebar';
import { NodeInspector } from './NodeInspector';
import { ProposalReviewPanel } from './ProposalReviewPanel';
import { factFlowId, runOutcomeText, runStatusLine } from './runFacts';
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
  const [columns, changeColumns] = useViewLayout('flow.designer.canvas', INITIAL_COLUMNS);
  const [opened, setOpened] = useState<OpenFlow | undefined>(undefined);
  const [dropZone] = useState(() => new CanvasDropZone());
  const [refreshKey, setRefreshKey] = useState(0);
  const [capabilities, setCapabilities] = useState<CapabilityEntry[] | undefined>(undefined);
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const [running, setRunning] = useState(false);
  const [runStatus, setRunStatus] = useState<string | undefined>(undefined);
  const [runError, setRunError] = useState<string | undefined>(undefined);
  const [lastTraceId, setLastTraceId] = useState<string | undefined>(undefined);
  const [waterfallOpen, setWaterfallOpen] = useState(false);
  const [proposalReviewOpen, setProposalReviewOpen] = useState(false);
  const activeTraceRef = useRef<string | undefined>(undefined);
  // Where a node was dropped or dragged by hand, kept across a save's remount; an arrange or
  // another flow forgets them, and the document carries none.
  const [positions, setPositions] = useState<Readonly<Record<string, XYPosition>>>({});
  // Kept with the revision it was raised on: a save or another flow drops it unshown.
  const [connectionProblem, setConnectionProblem] = useState<
    { revisionId: string; message: string } | undefined
  >(undefined);
  const selectedFlowId = useSelectedFlowId();
  const newFlowRequests = useNewFlowRequests();

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey only re-triggers the fetch; nothing in the body reads it
  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('flows.list', {})
      .then((response) => {
        if (live) setListings(response.flows);
      })
      .catch(() => {
        // The sidebar owns the list's error surface; this copy only feeds opening.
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
        // Without the registry the toolbox stays empty; the graph still opens.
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

  const resetWorkspace = useCallback((): void => {
    setPositions({});
    setSelectedNodeId(undefined);
    setSaveError(undefined);
    setRunStatus(undefined);
    setRunError(undefined);
    setLastTraceId(undefined);
    setWaterfallOpen(false);
    setProposalReviewOpen(false);
  }, []);

  // The response lands only while it still belongs to the open flow: clicking a second
  // flow before the first document arrives must not paint the first over the second.
  const open = useCallback(
    (summary: FlowSummary): void => {
      resetWorkspace();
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
            current?.revisionId === summary.headRevisionId
              ? { ...current, error: message }
              : current,
          );
        });
    },
    [resetWorkspace],
  );

  // A draft lives only in the workspace until Save writes it; the revision id stands in
  // for the generated flow id, because real revision ids are content hashes and never collide.
  const newFlow = useCallback((): void => {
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
  }, [resetWorkspace]);

  // The list lives in the shell's sidebar; the choice and the new-flow ask reach the
  // canvas through the store, so a draft is never chased by the last row clicked.
  useEffect(() => {
    if (newFlowRequests === 0) return;
    newFlow();
  }, [newFlowRequests, newFlow]);

  // The list's Refresh reaches the canvas' own copy of the list through the store.
  const listRefreshRequests = useListRefreshRequests();
  useEffect(() => {
    if (listRefreshRequests === 0) return;
    setRefreshKey((key) => key + 1);
  }, [listRefreshRequests]);

  useEffect(() => {
    if (selectedFlowId === undefined || listings === undefined) return;
    if (opened?.flowId === selectedFlowId) return;
    const summary = listings.find((flow) => flow.flowId === selectedFlowId);
    if (summary !== undefined) open(summary);
  }, [selectedFlowId, listings, opened?.flowId, open]);

  // A rename saved elsewhere, through the list's pencil, moves the head. A clean canvas
  // reopens on it; an unsaved one takes its details, so its own save cannot undo the rename.
  useEffect(() => {
    if (listings === undefined || opened === undefined) return;
    const summary = listings.find((flow) => flow.flowId === opened.flowId);
    if (summary === undefined || summary.headRevisionId === opened.revisionId) return;
    if (!opened.dirty) {
      open(summary);
      return;
    }
    setOpened((current) =>
      current?.flow === undefined ||
      current.flowId !== summary.flowId ||
      (current.flow.name === summary.name && current.flow.description === summary.description)
        ? current
        : {
            ...current,
            flow: setFlowDetails(current.flow, {
              name: summary.name,
              description: summary.description,
            }),
          },
    );
  }, [listings, opened, open]);

  const canEdit = opened !== undefined && !opened.readOnly && opened.flow !== undefined;

  // Every edit funnels through here: the working document moves, the dirty flag follows. The
  // updater reads the latest document, so edits landing in one tick compose instead of the
  // last overwriting the rest — a drop that moves several links keeps them all.
  const patchWorking = (patch: (flow: Flow) => Flow): void => {
    setOpened((current) =>
      current?.flow === undefined
        ? current
        : { ...current, flow: patch(current.flow), dirty: true },
    );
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
    patchWorking((flow) => addNode(flow, node));
    if (position !== undefined) {
      setPositions((current) => ({ ...current, [id]: position }));
    }
    setSelectedNodeId(id);
  };

  const handleRemoveNodes = (nodeIds: readonly string[]): void => {
    if (opened?.flow === undefined || !canEdit) return;
    patchWorking((flow) => {
      let next = flow;
      for (const nodeId of nodeIds) {
        next = removeNode(next, nodeId);
      }
      return next;
    });
    if (selectedNodeId !== undefined && nodeIds.includes(selectedNodeId)) {
      setSelectedNodeId(undefined);
    }
  };

  const handlePatchNode = (patch: Partial<FlowNode>): void => {
    if (opened?.flow === undefined || selectedNodeId === undefined || !canEdit) return;
    patchWorking((flow) => patchNode(flow, selectedNodeId, patch));
  };

  const handleConnectEdge = (edge: FlowEdge): void => {
    if (opened?.flow === undefined || !canEdit) return;
    patchWorking((flow) => addEdge(flow, edge));
  };

  const handleRemoveEdges = (edges: readonly FlowEdge[]): void => {
    if (opened?.flow === undefined || !canEdit) return;
    patchWorking((flow) => {
      let next = flow;
      for (const edge of edges) {
        next = removeEdge(next, edge);
      }
      return next;
    });
  };

  const handlePatchTrigger = (trigger: Trigger): void => {
    if (opened?.flow === undefined || !canEdit) return;
    patchWorking((flow) => ({ ...flow, trigger }));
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
        const savedFlowId = opened.flowId;
        setOpened((current) =>
          current === undefined
            ? current
            : { ...current, revisionId: savedRevisionId, dirty: false },
        );
        // Until the refresh lands, the list still names the old head, and a clean canvas
        // reopens on a head it disagrees with: the save would reopen the old revision.
        setListings((current) =>
          current?.map((flow) =>
            flow.flowId === savedFlowId ? { ...flow, headRevisionId: savedRevisionId } : flow,
          ),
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
      setOpened((current) =>
        current === undefined ? current : { ...current, error: messageOf(error) },
      );
    });
  };

  // The head moved — possibly its status too — so the listing is re-read and the flow
  // reopened from the fresh summary rather than patched in place.
  const reopenFlow = async (flowId: string): Promise<void> => {
    const listing = await getIpcClient().invoke('flows.list', {});
    setListings(listing.flows);
    const summary = listing.flows.find((flow) => flow.flowId === flowId);
    if (summary !== undefined) open(summary);
  };

  const shownConnectionProblem =
    connectionProblem !== undefined && connectionProblem.revisionId === opened?.revisionId
      ? connectionProblem.message
      : undefined;

  const handleArrange = (arrangeDirection: ArrangeDirection): void => {
    setPositions({});
    changeColumns({ arrangeDirection });
  };

  const selectedNode =
    opened?.flow === undefined
      ? undefined
      : opened.flow.nodes.find((node) => node.id === selectedNodeId);

  return (
    <CanvasDropContext value={dropZone}>
      <CanvasSurface
        className={canEdit ? 'dl-editor has-toolbar' : 'dl-editor'}
        style={{ '--dl-panel-clearance': calculatePanelClearance(columns) } as CSSProperties}
      >
        <FloatingPanel side="start" label="Flow list" title="Flows">
          <FlowSidebar />
        </FloatingPanel>
        <div className="designer-canvas">
          {opened === undefined ? (
            <EmptyState
              title="No flow selected"
              hint="Pick a flow in the list, or start a new one."
            />
          ) : opened.error !== undefined ? (
            <ErrorState
              title={`The flow "${opened.flowId}" could not be opened`}
              message={opened.error}
            />
          ) : opened.flow === undefined ? (
            <Spinner label="Loading the flow document" />
          ) : (
            <FlowCanvas
              key={opened.revisionId}
              flow={opened.flow}
              positions={positions}
              schemas={schemas}
              canEdit={canEdit}
              selectedNodeId={selectedNodeId}
              arrangeDirection={columns.arrangeDirection}
              onSelectNode={setSelectedNodeId}
              onDropCapability={(capabilityId, position) => createNode(capabilityId, position)}
              onRemoveNodes={handleRemoveNodes}
              onConnectEdge={handleConnectEdge}
              onRemoveEdges={handleRemoveEdges}
              onConnectionProblemChange={(message) =>
                setConnectionProblem(
                  message === undefined ? undefined : { revisionId: opened.revisionId, message },
                )
              }
              onArrange={handleArrange}
              onMoveNodes={(moved) => setPositions((current) => ({ ...current, ...moved }))}
            />
          )}
        </div>
        <div className="dl-canvas-top">
          <div className="dl-canvas-notices">
            {opened?.flow !== undefined && opened.readOnly ? (
              <p className="designer-notice" role="status">
                <Tag tone="accent">proposed</Tag>
                <span className="designer-notice-text">
                  An agent proposed this flow. It runs once a human activates it.
                </span>
                <Button variant="secondary" onClick={() => setProposalReviewOpen(true)}>
                  Review proposal
                </Button>
              </p>
            ) : null}
            {shownConnectionProblem === undefined ? null : (
              <p className="designer-action-error" role="alert">
                {shownConnectionProblem}
              </p>
            )}
            {saveError === undefined ? null : (
              <p className="designer-action-error" role="alert">
                {saveError}
              </p>
            )}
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
            {runError === undefined ? null : (
              <p className="designer-action-error" role="alert">
                {runError}
              </p>
            )}
          </div>
        </div>
        {canEdit ? (
          <div className="dl-canvas-toolbar" role="toolbar" aria-label="Flow actions">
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
          </div>
        ) : null}
        <DesignerSidePanel
          isCollapsed={!columns.isPanelOpen}
          widthPx={columns.panelWidthPx}
          onResize={(panelWidthPx) => changeColumns({ panelWidthPx })}
          onCollapsedChange={(isCollapsed) => changeColumns({ isPanelOpen: !isCollapsed })}
          toolbox={
            canEdit && groups.length > 0 ? (
              <section className="designer-section">
                <h3 className="designer-section-title">Toolbox</h3>
                <DesignPalette groups={groups} />
              </section>
            ) : (
              <EmptyState
                title="No toolbox"
                hint={
                  canEdit
                    ? 'No capability is registered to drop onto the canvas.'
                    : 'The toolbox needs an editable flow.'
                }
              />
            )
          }
          inspector={
            canEdit && opened.flow !== undefined && selectedNodeId === TRIGGER_NODE_ID ? (
              <TriggerInspector trigger={opened.flow.trigger} onChange={handlePatchTrigger} />
            ) : canEdit && opened.flow !== undefined && selectedNode !== undefined ? (
              <NodeInspector
                flow={opened.flow}
                node={selectedNode}
                capabilities={capabilities ?? []}
                onPatch={handlePatchNode}
                onRemove={() => handleRemoveNodes([selectedNode.id])}
                onClose={() => setSelectedNodeId(undefined)}
              />
            ) : (
              <EmptyState
                title="Nothing selected"
                hint="Select a node to see its settings, or the start for the trigger."
              />
            )
          }
        />
        <Drawer
          open={proposalReviewOpen || (waterfallOpen && lastTraceId !== undefined)}
          onClose={() => {
            setProposalReviewOpen(false);
            setWaterfallOpen(false);
          }}
          title={proposalReviewOpen ? 'Proposal review' : 'Trace'}
        >
          {proposalReviewOpen ? (
            opened?.readOnly && opened.flow !== undefined ? (
              <ProposalReviewPanel
                key={`${opened.flowId}:${opened.revisionId}`}
                flowId={opened.flowId}
                proposalRevisionId={opened.revisionId}
                activeRevisionId={opened.activeRevisionId}
                proposal={opened.flow}
                onDecided={handleProposalDecided}
              />
            ) : null
          ) : lastTraceId === undefined ? null : (
            <TracePanel key={lastTraceId} traceId={lastTraceId} />
          )}
        </Drawer>
      </CanvasSurface>
    </CanvasDropContext>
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
