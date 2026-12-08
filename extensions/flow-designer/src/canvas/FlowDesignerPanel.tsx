import { useCallback, useState } from 'react';
import type { Trigger } from '@anvil/sdk';
import { Button, EmptyState, IconButton, Select } from '@anvil/ui';
import { INITIAL_COLUMNS } from '../designerColumns';
import type { DesignerColumns } from '../designerColumns';
import { DesignerSidePanel } from '../DesignerSidePanel';
import { FlowList } from '../FlowList';
import { TriggerEditor } from '../TriggerEditor';
import { triggerSummary } from '../triggerEditing';
import { DIGEST_TRIGGER, FLOW_LIST_FIXTURES } from './canvasFixtures';
import type { FlowFixture } from './canvasFixtures';
import { DesignFrame } from './DesignFrame';
import type { DesignNodeData } from './designNode';
import { DesignPalette } from './DesignPalette';
import { PANEL_FRAGMENT } from './fragments';
import {
  DropZoneScope,
  FlowActions,
  FlowSearch,
  NodeFieldsInspector,
  noop,
  PALETTE_GROUPS,
} from './panelParts';

const [FIRST_FLOW] = FLOW_LIST_FIXTURES;

function findFlowBy(flowId: string): FlowFixture {
  return FLOW_LIST_FIXTURES.find((flow) => flow.flowId === flowId) ?? FIRST_FLOW;
}

/** The designer: the list in the left menu, the canvas behind, the floating panel right. */
export function FlowDesignerPanel() {
  const [selectedFlowId, setSelectedFlowId] = useState<string>(FIRST_FLOW.flowId);
  const [selectedNode, setSelectedNode] = useState<DesignNodeData | undefined>();
  const [columns, setColumns] = useState(INITIAL_COLUMNS);
  const changeColumns = useCallback(
    (change: Partial<DesignerColumns>) => setColumns((current) => ({ ...current, ...change })),
    [],
  );
  const flow = findFlowBy(selectedFlowId);
  return (
    <DropZoneScope>
      <div className="design-mock">
        <aside className="dl-mock-sidebar">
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
              onEditDetails={noop}
            />
          </div>
        </aside>
        <section className="dl-editor">
          <header className="dl-editor-header">
            <span className="dl-flow-name">{flow.name}</span>
            <div className="dl-editor-header-end">
              <FlowActions size="sm" />
              <IconButton
                icon="inspector"
                label="Designer panel"
                pressed={columns.isPanelOpen}
                onClick={() => changeColumns({ isPanelOpen: !columns.isPanelOpen })}
              />
            </div>
          </header>
          <div className="dl-editor-body">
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
          </div>
        </section>
      </div>
    </DropZoneScope>
  );
}

/** What the editor's inspector shows: the selected node's settings, the trigger's for the start. */
export function EditorInspector({ selectedNode }: { selectedNode: DesignNodeData | undefined }) {
  if (selectedNode === undefined) {
    return (
      <EmptyState
        title="Nothing selected"
        hint="Select a node to see its settings, or the start for the trigger."
      />
    );
  }
  if (selectedNode.kind === 'start') return <TriggerInspector />;
  return <NodeFieldsInspector node={selectedNode} />;
}

function TriggerInspector() {
  const [trigger, setTrigger] = useState<Trigger>(DIGEST_TRIGGER);
  return (
    <div className="dl-inspector">
      <div className="dl-inspector-head">
        <h3 className="dl-inspector-title">Trigger</h3>
        <span className="designer-mono">{triggerSummary(trigger)}</span>
      </div>
      <TriggerEditor trigger={trigger} onChange={setTrigger} />
    </div>
  );
}
