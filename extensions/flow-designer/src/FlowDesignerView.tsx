import { useEffect, useMemo, useRef, useState } from 'react';
import type { XYPosition } from '@xyflow/react';
import {
  buildTraceTree,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Spinner,
  Tag,
  TraceWaterfall,
} from '@anvil/ui';
import { diffFlows, getIpcClient } from '@anvil/sdk';
import type { FactDto, Flow, FlowDiff, FlowEdge, FlowNode, IpcResponse, Trigger } from '@anvil/sdk';
import { useFacts } from '@anvil/sdk/react';
import { filterFlows } from './canvasLayout';
import type { FlowStatusFilter } from './canvasLayout';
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
import { FlowDiffSummary } from './FlowDiffSummary';
import { FlowPalette } from './FlowPalette';
import { NodeInspector } from './NodeInspector';
import { ProposalReviewPanel } from './ProposalReviewPanel';
import { factFlowId, runOutcomeText, runStatusLine } from './runFacts';
import { TriggerEditor } from './TriggerEditor';
import { triggerSummary } from './triggerEditing';
import './flowDesigner.css';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];
type RevisionSummary = IpcResponse<'flows.listRevisions'>['revisions'][number];

const statusTone: Record<FlowSummary['status'], 'success' | 'accent' | 'neutral'> = {
  active: 'success',
  proposed: 'accent',
  inactive: 'neutral',
};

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
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<FlowStatusFilter>('all');
  const [opened, setOpened] = useState<OpenFlow | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);
  const [capabilities, setCapabilities] = useState<CapabilityEntry[] | undefined>(undefined);
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>(undefined);
  const [triggerEditing, setTriggerEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [revisions, setRevisions] = useState<RevisionSummary[] | undefined>(undefined);
  const [historyError, setHistoryError] = useState<string | undefined>(undefined);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | undefined>(undefined);
  const [selectedDiff, setSelectedDiff] = useState<FlowDiff | undefined>(undefined);
  const [diffLoading, setDiffLoading] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [revertError, setRevertError] = useState<string | undefined>(undefined);
  const revisionRequest = useRef(0);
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

  const historyFlowId = historyOpen ? opened?.flowId : undefined;
  useEffect(() => {
    if (historyFlowId === undefined) return;
    let live = true;
    setRevisions(undefined);
    setHistoryError(undefined);
    getIpcClient()
      .invoke('flows.listRevisions', { flowId: historyFlowId })
      .then((response) => {
        if (live) setRevisions(response.revisions);
      })
      .catch((error: unknown) => {
        if (live) setHistoryError(messageOf(error));
      });
    return () => {
      live = false;
    };
  }, [historyFlowId]);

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

  const resetWorkspace = (): void => {
    setPositions({});
    setSelectedNodeId(undefined);
    setTriggerEditing(false);
    setSaveError(undefined);
    setHistoryOpen(false);
    setSelectedRevisionId(undefined);
    setSelectedDiff(undefined);
    setRevertError(undefined);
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

  const openHistory = (): void => {
    setSelectedRevisionId(undefined);
    setSelectedDiff(undefined);
    setRevertError(undefined);
    setHistoryOpen(true);
  };

  // The diff answers "what would reverting change": the selected revision against the
  // working document, not against its predecessor.
  const selectRevision = (revisionId: string): void => {
    revisionRequest.current += 1;
    const request = revisionRequest.current;
    setSelectedRevisionId(revisionId);
    setSelectedDiff(undefined);
    if (opened?.flow === undefined) return;
    const working = opened.flow;
    setDiffLoading(true);
    getIpcClient()
      .invoke('flows.getRevision', { revisionId })
      .then((response) => {
        if (revisionRequest.current !== request) return;
        setSelectedDiff(
          response.status === 'ok' && response.revision !== undefined
            ? diffFlows(working, response.revision.content)
            : undefined,
        );
      })
      .catch(() => {
        if (revisionRequest.current === request) setSelectedDiff(undefined);
      })
      .finally(() => {
        if (revisionRequest.current === request) setDiffLoading(false);
      });
  };

  // Revert moves the head to the target revision and takes its status: reverting to a
  // proposed shape parks the head at proposed. The listing is re-read because the head,
  // and possibly the status, moved.
  const handleRevert = async (revisionId: string): Promise<void> => {
    if (opened === undefined || reverting) return;
    const flowId = opened.flowId;
    setReverting(true);
    try {
      const response = await getIpcClient().invoke('flows.revert', { revisionId });
      if (response.status === 'rejected') {
        setRevertError(response.reason ?? 'the revert was rejected');
        return;
      }
      setRevertError(undefined);
      setSelectedRevisionId(undefined);
      setSelectedDiff(undefined);
      await reopenFlow(flowId);
    } catch (error: unknown) {
      setRevertError(messageOf(error));
    } finally {
      setReverting(false);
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

  return (
    <section className="designer-view">
      <aside className="designer-sidebar">
        <div className="designer-sidebar-header">
          <h2 className="designer-heading">Flow designer</h2>
          <div className="designer-sidebar-actions">
            <Button variant="primary" onClick={newFlow}>
              New flow
            </Button>
            <Button variant="secondary" onClick={refresh}>
              Refresh
            </Button>
          </div>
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
              <div className="designer-doc-header">
                <Input
                  label="Name"
                  value={opened.flow.name}
                  disabled={!canEdit}
                  onChange={(name) => {
                    if (opened.flow === undefined) return;
                    patchWorking({ ...opened.flow, name });
                  }}
                />
                <span className="designer-doc-id" title={opened.flowId}>
                  {opened.flowId}
                </span>
              </div>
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
                <div className="designer-trigger-actions">
                  {canEdit ? (
                    <>
                      <Button variant="primary" loading={running} onClick={handleRunNow}>
                        Run now
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={!opened.dirty}
                        loading={saving}
                        onClick={handleSave}
                      >
                        Save
                      </Button>
                      <Button variant="secondary" onClick={() => setTriggerEditing(true)}>
                        Edit trigger
                      </Button>
                    </>
                  ) : null}
                  <Button variant="secondary" onClick={openHistory}>
                    History
                  </Button>
                </div>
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
      <Dialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Revision history"
        placement="side"
      >
        {historyError !== undefined ? (
          <ErrorState title="The revision history could not be read" message={historyError} />
        ) : revisions === undefined ? (
          <Spinner label="Loading revisions" />
        ) : revisions.length === 0 ? (
          <p className="designer-history-diff-empty">
            No revisions yet — this document has never been saved.
          </p>
        ) : (
          <ol className="designer-history-list">
            {[...revisions].reverse().map((revision) => {
              const isSelected = selectedRevisionId === revision.revisionId;
              const isHead = revision.revisionId === opened?.revisionId;
              return (
                <li key={revision.revisionId}>
                  <button
                    type="button"
                    className={
                      isSelected ? 'designer-history-entry is-selected' : 'designer-history-entry'
                    }
                    onClick={() => selectRevision(revision.revisionId)}
                  >
                    <span className="designer-mono" title={revision.revisionId}>
                      {revision.revisionId.slice(0, 8)}
                    </span>
                    <Tag tone={revision.status === 'active' ? 'success' : 'accent'}>
                      {revision.status}
                    </Tag>
                    <Tag tone={revision.author === 'human' ? 'neutral' : 'accent'}>
                      {revision.author}
                    </Tag>
                    <span className="designer-history-date">
                      {new Date(revision.createdAt).toLocaleString()}
                    </span>
                    {isHead ? <Tag tone="neutral">head</Tag> : null}
                  </button>
                  {isSelected ? (
                    <div className="designer-history-detail">
                      {diffLoading ? (
                        <Spinner label="Comparing revisions" />
                      ) : selectedDiff === undefined ? (
                        <p className="designer-history-diff-empty">
                          The revision could not be read.
                        </p>
                      ) : (
                        <>
                          <FlowDiffSummary diff={selectedDiff} />
                          {isHead ? null : (
                            <Button
                              variant="secondary"
                              loading={reverting}
                              onClick={() => handleRevert(revision.revisionId)}
                            >
                              Revert to this revision
                            </Button>
                          )}
                        </>
                      )}
                      {revertError !== undefined ? (
                        <p className="designer-action-error" role="alert">
                          {revertError}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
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
