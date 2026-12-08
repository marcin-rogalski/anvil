import { useCallback, useState } from 'react';
import type { Trigger } from '@anvil/sdk';
import { Button, EmptyState, IconButton } from '@anvil/ui';
import { ColumnResizeHandle } from '../ColumnResizeHandle';
import { INITIAL_COLUMNS } from '../designerColumns';
import type { DesignerColumns } from '../designerColumns';
import { FlowDetails } from '../FlowDetails';
import { FlowList } from '../FlowList';
import { InspectorColumn, InspectorToggle } from '../InspectorColumn';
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

// The narrowest toolbox still fits a menu card at its canvas width, with its dots.
const TOOLBOX_WIDTH = { minPx: 240, maxPx: 400 };

const [FIRST_FLOW] = FLOW_LIST_FIXTURES;

function findFlowBy(flowId: string): FlowFixture {
  return FLOW_LIST_FIXTURES.find((flow) => flow.flowId === flowId) ?? FIRST_FLOW;
}

interface ColumnsProps {
  readonly columns: DesignerColumns;
  readonly onChangeColumns: (change: Partial<DesignerColumns>) => void;
}

/** The designer: a home page listing every flow, and the editor of the flow opened from it. */
export function FlowDesignerPanel() {
  const [openFlowId, setOpenFlowId] = useState<string | undefined>(FIRST_FLOW.flowId);
  const [selectedFlowId, setSelectedFlowId] = useState<string>(FIRST_FLOW.flowId);
  const [columns, setColumns] = useState(INITIAL_COLUMNS);
  const changeColumns = useCallback(
    (change: Partial<DesignerColumns>) => setColumns((current) => ({ ...current, ...change })),
    [],
  );
  const openFlow = (flowId: string) => {
    setSelectedFlowId(flowId);
    setOpenFlowId(flowId);
  };
  if (openFlowId === undefined) {
    return (
      <FlowsHome
        selectedFlow={findFlowBy(selectedFlowId)}
        onSelectFlow={setSelectedFlowId}
        onOpenFlow={openFlow}
        columns={columns}
        onChangeColumns={changeColumns}
      />
    );
  }
  return (
    <FlowEditor
      flow={findFlowBy(openFlowId)}
      onLeave={() => setOpenFlowId(undefined)}
      columns={columns}
      onChangeColumns={changeColumns}
    />
  );
}

function ColumnsToggle({ columns, onChangeColumns }: ColumnsProps) {
  return (
    <InspectorToggle
      isOpen={columns.isInspectorOpen}
      onToggle={(isInspectorOpen) => onChangeColumns({ isInspectorOpen })}
    />
  );
}

function FlowsHome({
  selectedFlow,
  onSelectFlow,
  onOpenFlow,
  columns,
  onChangeColumns,
}: ColumnsProps & {
  selectedFlow: FlowFixture;
  onSelectFlow: (flowId: string) => void;
  onOpenFlow: (flowId: string) => void;
}) {
  return (
    <section className="dl-editor" aria-label="All flows">
      <header className="dl-editor-header">
        <h2 className="designer-heading">Flows</h2>
        <div className="dl-editor-header-end">
          <Button variant="primary" size="sm" onClick={noop}>
            New flow
          </Button>
          <ColumnsToggle columns={columns} onChangeColumns={onChangeColumns} />
        </div>
      </header>
      <div className="dl-editor-body">
        <div className="dl-home-list">
          <FlowSearch />
          <FlowList
            flows={FLOW_LIST_FIXTURES}
            selectedFlowId={selectedFlow.flowId}
            onSelectFlow={onSelectFlow}
            onEditFlow={onOpenFlow}
          />
        </div>
        <InspectorColumn
          isOpen={columns.isInspectorOpen}
          widthPx={columns.inspectorWidthPx}
          onResize={(inspectorWidthPx) => onChangeColumns({ inspectorWidthPx })}
          onClose={() => onChangeColumns({ isInspectorOpen: false })}
        >
          <FlowDetails
            key={selectedFlow.flowId}
            flow={selectedFlow}
            triggerText={selectedFlow.triggerDetail}
            isEditable={selectedFlow.status !== 'proposed'}
            saveError={undefined}
            onEdit={() => onOpenFlow(selectedFlow.flowId)}
            onSaveDetails={noop}
          />
        </InspectorColumn>
      </div>
    </section>
  );
}

function FlowEditor({
  flow,
  onLeave,
  columns,
  onChangeColumns,
}: ColumnsProps & {
  flow: FlowFixture;
  onLeave: () => void;
}) {
  const [selectedNode, setSelectedNode] = useState<DesignNodeData>();
  return (
    <DropZoneScope>
      <section className="dl-editor">
        <header className="dl-editor-header">
          <IconButton icon="back" label="All flows" onClick={onLeave} />
          <span className="dl-flow-name">{flow.name}</span>
          <div className="dl-editor-header-end">
            <FlowActions size="sm" />
            <ColumnsToggle columns={columns} onChangeColumns={onChangeColumns} />
          </div>
        </header>
        <div className="dl-editor-body">
          <div className="dl-editor-column" style={{ width: columns.toolboxWidthPx }}>
            <div className="dl-editor-column-scroll">
              <section className="designer-section">
                <h3 className="designer-section-title">Toolbox</h3>
                <DesignPalette groups={PALETTE_GROUPS} />
              </section>
            </div>
            <ColumnResizeHandle
              label="Resize the toolbox"
              edge="end"
              widthPx={columns.toolboxWidthPx}
              {...TOOLBOX_WIDTH}
              onResize={(toolboxWidthPx) => onChangeColumns({ toolboxWidthPx })}
            />
          </div>
          <div className="designer-canvas">
            <DesignFrame
              fragment={PANEL_FRAGMENT}
              isExpanded={false}
              isInteractive
              onSelectNode={setSelectedNode}
            />
          </div>
          <InspectorColumn
            isOpen={columns.isInspectorOpen}
            widthPx={columns.inspectorWidthPx}
            onResize={(inspectorWidthPx) => onChangeColumns({ inspectorWidthPx })}
            onClose={() => onChangeColumns({ isInspectorOpen: false })}
          >
            <EditorInspector selectedNode={selectedNode} />
          </InspectorColumn>
        </div>
      </section>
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
