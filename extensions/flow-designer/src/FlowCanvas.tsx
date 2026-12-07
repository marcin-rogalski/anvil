import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { Edge, Node, NodeChangeset, NodeProps, XYPosition } from '@xyflow/react';
import { Background, Controls, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Flow } from '@anvil/sdk';
import { toCanvasGraph } from './canvasLayout';
import { CAPABILITY_MIME } from './FlowPalette';

export function FlowCanvas({
  flow,
  positions,
  canEdit,
  selectedNodeId,
  onSelectNode,
  onDropCapability,
  onRemoveNodes,
}: {
  flow: Flow;
  positions: Readonly<Record<string, XYPosition>>;
  canEdit: boolean;
  selectedNodeId: string | undefined;
  onSelectNode: (nodeId: string | undefined) => void;
  onDropCapability: (capabilityId: string, position: XYPosition) => void;
  onRemoveNodes: (nodeIds: readonly string[]) => void;
}) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner
        flow={flow}
        positions={positions}
        canEdit={canEdit}
        selectedNodeId={selectedNodeId}
        onSelectNode={onSelectNode}
        onDropCapability={onDropCapability}
        onRemoveNodes={onRemoveNodes}
      />
    </ReactFlowProvider>
  );
}

const nodeTypes = { step: FlowStepNode };

function FlowCanvasInner({
  flow,
  positions,
  canEdit,
  selectedNodeId,
  onSelectNode,
  onDropCapability,
  onRemoveNodes,
}: {
  flow: Flow;
  positions: Readonly<Record<string, XYPosition>>;
  canEdit: boolean;
  selectedNodeId: string | undefined;
  onSelectNode: (nodeId: string | undefined) => void;
  onDropCapability: (capabilityId: string, position: XYPosition) => void;
  onRemoveNodes: (nodeIds: readonly string[]) => void;
}) {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const { screenToFlowPosition } = useReactFlow();
  const selectedRef = useRef<string | undefined>(undefined);

  const onNodesChange = useCallback((changes: NodeChangeset<Node>) => {
    setNodes((current) => changes.applyTo(current));
  }, []);

  useEffect(() => {
    selectedRef.current = selectedNodeId;
  }, [selectedNodeId]);

  // The document is the source; the canvas state is a view of it. A re-seed keeps
  // wherever a node was dragged (local state first), then a dropped placement, then
  // the derived layout — positions are ephemeral and never enter the document.
  useEffect(() => {
    const graph = toCanvasGraph(flow);
    setNodes((current) => {
      const dragged = new Map(current.map((node) => [node.id, node.position]));
      return graph.nodes.map((node) => ({
        id: node.id,
        type: 'step',
        position: dragged.get(node.id) ?? positions[node.id] ?? node.position,
        selected: node.id === selectedRef.current,
        data: { label: node.data.label, detail: node.data.detail },
      }));
    });
    setEdges(
      graph.edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: edge.label,
      })),
    );
    // The setters are stable; the effect re-runs on the document and the placements.
  }, [flow, positions]);

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    if (!canEdit) return;
    const capabilityId = event.dataTransfer.getData(CAPABILITY_MIME);
    if (capabilityId.length === 0) return;
    event.preventDefault();
    onDropCapability(capabilityId, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  };

  return (
    <section
      className="designer-canvas-frame"
      aria-label="Flow canvas"
      onDragOver={(event) => {
        if (!canEdit) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={onDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodesDelete={(deleted) => onRemoveNodes(deleted.map((node) => node.id))}
        onNodeClick={(_event, node) => {
          if (canEdit) onSelectNode(node.id);
        }}
        onPaneClick={() => {
          if (canEdit) onSelectNode(undefined);
        }}
        nodesDraggable={canEdit}
        elementsSelectable={canEdit}
        nodesConnectable={false}
        fitView
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </section>
  );
}

function FlowStepNode({ data, selected }: NodeProps) {
  const label = typeof data.label === 'string' ? data.label : '';
  const detail = typeof data.detail === 'string' ? data.detail : '';
  return (
    <div className={selected ? 'designer-step is-selected' : 'designer-step'}>
      <span className="designer-step-label">{label}</span>
      <span className="designer-step-detail">{detail}</span>
    </div>
  );
}
