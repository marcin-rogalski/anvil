import { useCallback, useState } from 'react';
import type { Trigger } from '@anvil/sdk';
import {
  Button,
  buildTraceTree,
  Drawer,
  EmptyState,
  IconButton,
  Select,
  Tag,
  TraceWaterfall,
} from '@anvil/ui';
import { INITIAL_COLUMNS } from '../designerColumns';
import type { DesignerColumns } from '../designerColumns';
import { DesignerSidePanel } from '../DesignerSidePanel';
import { FlowDetailsForm } from '../FlowDetailsModal';
import { FlowList } from '../FlowList';
import { ProposalDecision } from '../ProposalReviewPanel';
import { runOutcomeText } from '../runFacts';
import {
  DIGEST_TRIGGER,
  FLOW_LIST_FIXTURES,
  PROPOSAL_DIFF,
  PROPOSAL_META,
  RUN_TRACE_FACTS,
} from './canvasFixtures';
import type { FlowFixture } from './canvasFixtures';
import { DesignFrame } from './DesignFrame';
import type { DesignNodeData } from './designNode';
import { DesignPalette } from './DesignPalette';
import { PANEL_FRAGMENT } from './fragments';
import { TriggerInspector } from './TriggerInspector';
import {
  DropZoneScope,
  FlowActions,
  FlowSearch,
  FramedDialog,
  NodeFieldsInspector,
  noop,
  PALETTE_GROUPS,
} from './panelParts';

const [FIRST_FLOW] = FLOW_LIST_FIXTURES;

const RUN_TRACE = buildTraceTree(RUN_TRACE_FACTS);

/** What floats over the designer: the details modal, or the drawer with a trace or a proposal. */
export type DesignerOverlay = 'details' | 'trace' | 'proposal';

function findFlowBy(flowId: string): FlowFixture {
  return FLOW_LIST_FIXTURES.find((flow) => flow.flowId === flowId) ?? FIRST_FLOW;
}

/** The designer as the app draws it: the strip above, the canvas behind, the panels over it. */
export function FlowDesignerPanel({
  initialFlowId = FIRST_FLOW.flowId,
  initialOverlay,
}: {
  initialFlowId?: string | undefined;
  initialOverlay?: DesignerOverlay | undefined;
}) {
  const [selectedFlowId, setSelectedFlowId] = useState(initialFlowId);
  const [detailsFlowId, setDetailsFlowId] = useState(initialFlowId);
  const [selectedNode, setSelectedNode] = useState<DesignNodeData | undefined>();
  const [columns, setColumns] = useState(INITIAL_COLUMNS);
  const [overlay, setOverlay] = useState(initialOverlay);
  const [hasRun, setHasRun] = useState(initialOverlay === 'trace');
  const changeColumns = useCallback(
    (change: Partial<DesignerColumns>) => setColumns((current) => ({ ...current, ...change })),
    [],
  );
  const closeOverlay = (): void => setOverlay(undefined);
  const flow = findFlowBy(selectedFlowId);
  const detailsFlow = findFlowBy(detailsFlowId);
  return (
    <DropZoneScope>
      <section className="dl-editor">
        <header className="dl-editor-header">
          <span className="dl-flow-name">{flow.name}</span>
          <div className="dl-editor-header-end">
            <FlowActions size="sm" onRun={() => setHasRun(true)} />
            <IconButton
              icon="inspector"
              label="Designer panel"
              pressed={columns.isPanelOpen}
              onClick={() => changeColumns({ isPanelOpen: !columns.isPanelOpen })}
            />
          </div>
        </header>
        <div className="dl-flow-meta">
          {flow.status === 'proposed' ? (
            <p className="designer-notice" role="status">
              <Tag tone="accent">proposed</Tag> The head is an agent proposal — this shows the
              document as proposed; it fires only once a human activates it.
              <Button variant="secondary" onClick={() => setOverlay('proposal')}>
                Review proposal
              </Button>
            </p>
          ) : null}
          <div className="designer-trigger-bar">
            <Tag tone="neutral">{flow.triggerKind}</Tag>
            <span className="designer-trigger-summary">{flow.triggerDetail}</span>
          </div>
          {hasRun ? (
            <p className="designer-run-status" role="status">
              <span>{runOutcomeText('completed', undefined, undefined)}</span>
              <Button variant="ghost" onClick={() => setOverlay('trace')}>
                View trace
              </Button>
            </p>
          ) : null}
        </div>
        <div className="dl-editor-body">
          <aside className="dl-flow-panel" aria-label="Flow list">
            <div className="dl-sidebar">
              <div className="dl-sidebar-head">
                <Button variant="primary" size="sm" onClick={noop}>
                  New flow
                </Button>
                <Button variant="secondary" size="sm" onClick={noop}>
                  Refresh
                </Button>
              </div>
              <FlowSearch />
              <Select
                label="Status"
                value="all"
                onChange={noop}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'active', label: 'Active' },
                ]}
              />
              <FlowList
                flows={FLOW_LIST_FIXTURES}
                selectedFlowId={selectedFlowId}
                onSelectFlow={setSelectedFlowId}
                onEditDetails={(flowId) => {
                  setDetailsFlowId(flowId);
                  setOverlay('details');
                }}
              />
            </div>
          </aside>
          <div className="designer-canvas">
            <DesignFrame
              fragment={PANEL_FRAGMENT}
              isExpanded={false}
              isInteractive
              onSelectNode={setSelectedNode}
            />
          </div>
          <DesignerSidePanel
            isOpen={columns.isPanelOpen}
            widthPx={columns.panelWidthPx}
            onResize={(panelWidthPx) => changeColumns({ panelWidthPx })}
            onClose={() => changeColumns({ isPanelOpen: false })}
            toolbox={
              <section className="designer-section">
                <h3 className="designer-section-title">Toolbox</h3>
                <DesignPalette groups={PALETTE_GROUPS} />
              </section>
            }
            inspector={<EditorInspector selectedNode={selectedNode} />}
          />
          <Drawer
            open={overlay === 'trace' || overlay === 'proposal'}
            onClose={closeOverlay}
            title={overlay === 'proposal' ? 'Proposal review' : 'Trace'}
          >
            {overlay === 'proposal' ? (
              <ProposalDecision
                meta={PROPOSAL_META}
                diff={PROPOSAL_DIFF}
                onDecide={async () => closeOverlay()}
              />
            ) : (
              <div className="designer-trace-panel">
                <TraceWaterfall nodes={RUN_TRACE} onSelect={noop} />
              </div>
            )}
          </Drawer>
        </div>
        {overlay === 'details' ? (
          <FramedDialog title="Flow details">
            <FlowDetailsForm
              key={detailsFlow.flowId}
              summary={detailsFlow}
              onSave={async () => closeOverlay()}
              onCancel={closeOverlay}
            />
          </FramedDialog>
        ) : null}
      </section>
    </DropZoneScope>
  );
}

/** What the editor's inspector shows: the selected node's settings, the trigger's for the start. */
export function EditorInspector({ selectedNode }: { selectedNode: DesignNodeData | undefined }) {
  const [trigger, setTrigger] = useState<Trigger>(DIGEST_TRIGGER);
  if (selectedNode === undefined) {
    return (
      <EmptyState
        title="Nothing selected"
        hint="Select a node to see its settings, or the start for the trigger."
      />
    );
  }
  if (selectedNode.kind === 'start') {
    return <TriggerInspector trigger={trigger} onChange={setTrigger} />;
  }
  return <NodeFieldsInspector node={selectedNode} />;
}
