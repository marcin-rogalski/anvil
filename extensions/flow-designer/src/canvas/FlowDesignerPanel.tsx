import { useCallback, useEffect, useState } from 'react';
import type { AnimationEvent, KeyboardEvent, ReactNode } from 'react';
import type { Trigger } from '@anvil/sdk';
import { Button, EmptyState, IconButton, Input, Textarea } from '@anvil/ui';
import { TriggerEditor } from '../TriggerEditor';
import { triggerSummary } from '../triggerEditing';
import { DIGEST_TRIGGER, FLOW_LIST_FIXTURES } from './canvasFixtures';
import { ColumnResizeHandle } from './columnResize';
import { DesignFrame } from './DesignFrame';
import type { DesignNodeData } from './designNode';
import { DesignPalette } from './DesignPalette';
import { PANEL_FRAGMENT } from './fragments';
import type { FlowSummary } from './panelParts';
import {
  DropZoneScope,
  FlowActions,
  FlowList,
  FlowSearch,
  FlowStatus,
  NodeFieldsInspector,
  noop,
  PALETTE_GROUPS,
} from './panelParts';

interface EditorColumns {
  readonly toolboxWidthPx: number;
  readonly inspectorWidthPx: number;
  readonly isInspectorOpen: boolean;
}

// The narrowest toolbox still fits a menu card at its canvas width, with its dots.
const TOOLBOX_WIDTH = { minPx: 240, maxPx: 400 };
const INSPECTOR_WIDTH = { minPx: 240, maxPx: 480 };
const INITIAL_COLUMNS: EditorColumns = {
  toolboxWidthPx: 240,
  inspectorWidthPx: 280,
  isInspectorOpen: true,
};
// The net for a missed animationend, longer than the exit animation in flowDesignerPanel.css.
const CLOSE_FALLBACK_MS = 400;

const [FIRST_FLOW] = FLOW_LIST_FIXTURES;

function findFlowBy(flowId: string): FlowSummary {
  return FLOW_LIST_FIXTURES.find((flow) => flow.flowId === flowId) ?? FIRST_FLOW;
}

interface ColumnsProps {
  readonly columns: EditorColumns;
  readonly onChangeColumns: (change: Partial<EditorColumns>) => void;
}

/** The designer: a home page listing every flow, and the editor of the flow opened from it. */
export function FlowDesignerPanel() {
  const [openFlowId, setOpenFlowId] = useState<string | undefined>(FIRST_FLOW.flowId);
  const [selectedFlowId, setSelectedFlowId] = useState<string>(FIRST_FLOW.flowId);
  const [columns, setColumns] = useState(INITIAL_COLUMNS);
  const changeColumns = useCallback(
    (change: Partial<EditorColumns>) => setColumns((current) => ({ ...current, ...change })),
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

function InspectorToggle({ columns, onChangeColumns }: ColumnsProps) {
  return (
    <IconButton
      icon="inspector"
      label="Inspector"
      pressed={columns.isInspectorOpen}
      onClick={() => onChangeColumns({ isInspectorOpen: !columns.isInspectorOpen })}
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
  selectedFlow: FlowSummary;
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
          <InspectorToggle columns={columns} onChangeColumns={onChangeColumns} />
        </div>
      </header>
      <div className="dl-editor-body">
        <div className="dl-home-list">
          <FlowSearch />
          <FlowList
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
          <FlowDetailsInspector
            flow={selectedFlow}
            onEdit={() => onOpenFlow(selectedFlow.flowId)}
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
  flow: FlowSummary;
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
            <InspectorToggle columns={columns} onChangeColumns={onChangeColumns} />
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

function InspectorColumn({
  isOpen,
  widthPx,
  onResize,
  onClose,
  children,
}: {
  isOpen: boolean;
  widthPx: number;
  onResize: (widthPx: number) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const [wasOpen, setWasOpen] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);
  // Set while rendering, so the commit that closes the column already plays its exit.
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    setIsClosing(!isOpen && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  useEffect(() => {
    if (!isClosing) return;
    const timer = setTimeout(() => setIsClosing(false), CLOSE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [isClosing]);
  if (!isOpen && !isClosing) return null;

  const leave = (event: AnimationEvent<HTMLElement>) => {
    if (event.animationName === 'dl-inspector-out') setIsClosing(false);
  };
  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // Escape in a field belongs to the field.
    const keptBy = '[role="dialog"], input, textarea, select, [contenteditable="true"]';
    if (event.target instanceof Element && event.target.closest(keptBy) !== null) return;
    onClose();
  };
  return (
    <aside
      tabIndex={-1}
      className="dl-inspector-column"
      aria-label="Inspector"
      data-closing={isClosing ? '' : undefined}
      style={{ width: widthPx }}
      onKeyDown={closeOnEscape}
      onAnimationEnd={leave}
    >
      <ColumnResizeHandle
        label="Resize the inspector"
        edge="start"
        widthPx={widthPx}
        {...INSPECTOR_WIDTH}
        onResize={onResize}
      />
      <div className="dl-inspector-bar">
        <h2 className="dl-inspector-bar-title">Inspector</h2>
        <IconButton icon="close" label="Close the inspector" shortcut="Esc" onClick={onClose} />
      </div>
      <div className="dl-inspector-body">{children}</div>
    </aside>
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

/** A flow's own details, shown beside the list of flows. */
export function FlowDetailsInspector({ flow, onEdit }: { flow: FlowSummary; onEdit: () => void }) {
  return (
    <div className="dl-inspector">
      <div className="dl-flow-details-head">
        <FlowStatus flow={flow} />
        <span className="designer-mono">{flow.triggerDetail}</span>
        <Button variant="primary" size="sm" ariaLabel={`Edit ${flow.name}`} onClick={onEdit}>
          Edit
        </Button>
      </div>
      <div className="dl-flow-details-title">
        <Input ariaLabel="Name" value={flow.name} onChange={noop} />
        <span className="designer-mono">{flow.flowId}</span>
      </div>
      <Textarea
        label="Description"
        value={flow.description}
        placeholder="What this flow is for"
        onChange={noop}
      />
    </div>
  );
}
