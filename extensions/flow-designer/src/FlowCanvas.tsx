import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { Connection, Edge, Node, NodeChangeset, NodeProps, XYPosition } from '@xyflow/react';
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Flow, FlowEdge } from '@anvil/sdk';
import { toCanvasGraph } from './canvasLayout';
import {
  edgeForAttempt,
  edgeKey,
  findConnectionProblem,
  handlesForNode,
  WHOLE_HANDLE,
} from './connections';
import type { CapabilitySchemas, ConnectionAttempt } from './connections';
import { CAPABILITY_MIME } from './FlowPalette';

export function FlowCanvas({
  flow,
  positions,
  schemas,
  canEdit,
  selectedNodeId,
  onSelectNode,
  onDropCapability,
  onRemoveNodes,
  onConnectEdge,
  onRemoveEdges,
}: {
  flow: Flow;
  positions: Readonly<Record<string, XYPosition>>;
  schemas: ReadonlyMap<string, CapabilitySchemas>;
  canEdit: boolean;
  selectedNodeId: string | undefined;
  onSelectNode: (nodeId: string | undefined) => void;
  onDropCapability: (capabilityId: string, position: XYPosition) => void;
  onRemoveNodes: (nodeIds: readonly string[]) => void;
  onConnectEdge: (edge: FlowEdge) => void;
  onRemoveEdges: (edges: readonly FlowEdge[]) => void;
}) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner
        flow={flow}
        positions={positions}
        schemas={schemas}
        canEdit={canEdit}
        selectedNodeId={selectedNodeId}
        onSelectNode={onSelectNode}
        onDropCapability={onDropCapability}
        onRemoveNodes={onRemoveNodes}
        onConnectEdge={onConnectEdge}
        onRemoveEdges={onRemoveEdges}
      />
    </ReactFlowProvider>
  );
}

const nodeTypes = { step: FlowStepNode };

function FlowCanvasInner({
  flow,
  positions,
  schemas,
  canEdit,
  selectedNodeId,
  onSelectNode,
  onDropCapability,
  onRemoveNodes,
  onConnectEdge,
  onRemoveEdges,
}: {
  flow: Flow;
  positions: Readonly<Record<string, XYPosition>>;
  schemas: ReadonlyMap<string, CapabilitySchemas>;
  canEdit: boolean;
  selectedNodeId: string | undefined;
  onSelectNode: (nodeId: string | undefined) => void;
  onDropCapability: (capabilityId: string, position: XYPosition) => void;
  onRemoveNodes: (nodeIds: readonly string[]) => void;
  onConnectEdge: (edge: FlowEdge) => void;
  onRemoveEdges: (edges: readonly FlowEdge[]) => void;
}) {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [connectionError, setConnectionError] = useState<string | undefined>(undefined);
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
    const nodesById = new Map(flow.nodes.map((node) => [node.id, node]));
    setNodes((current) => {
      const dragged = new Map(current.map((node) => [node.id, node.position]));
      return graph.nodes.map((node) => {
        const documentNode = nodesById.get(node.id);
        const handles = handlesForNode(
          documentNode,
          documentNode?.capability === undefined ? undefined : schemas.get(documentNode.capability),
        );
        return {
          id: node.id,
          type: 'step',
          position: dragged.get(node.id) ?? positions[node.id] ?? node.position,
          selected: node.id === selectedRef.current,
          data: {
            label: node.data.label,
            detail: node.data.detail,
            inputs: handles.inputs,
            outputs: handles.outputs,
          },
        };
      });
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
  }, [flow, positions, schemas]);

  const onDrop = (event: DragEvent<HTMLElement>): void => {
    if (!canEdit) return;
    const capabilityId = event.dataTransfer.getData(CAPABILITY_MIME);
    if (capabilityId.length === 0) return;
    event.preventDefault();
    onDropCapability(capabilityId, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  };

  // The shared comparison decides: the refusal is the engine's own reason, shown where
  // the connection was attempted, and the edge simply never lands in the document.
  const handleConnect = (connection: Connection): void => {
    const attempt: ConnectionAttempt = {
      source: connection.source ?? '',
      sourceHandle: connection.sourceHandle,
      target: connection.target ?? '',
      targetHandle: connection.targetHandle,
    };
    const problem = findConnectionProblem(flow, schemas, attempt);
    if (problem !== undefined) {
      setConnectionError(problem);
      return;
    }
    const edge = edgeForAttempt(attempt);
    if (edge === undefined) return;
    setConnectionError(undefined);
    onConnectEdge(edge);
  };

  return (
    <section
      className={canEdit ? 'designer-canvas-frame' : 'designer-canvas-frame is-readonly'}
      aria-label="Flow canvas"
      onDragOver={(event) => {
        if (!canEdit) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={onDrop}
    >
      {connectionError === undefined ? null : (
        <p className="designer-connection-error" role="alert">
          {connectionError}
        </p>
      )}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodesDelete={(deleted) => onRemoveNodes(deleted.map((node) => node.id))}
        onEdgesDelete={(deleted) => {
          const deletedKeys = new Set(deleted.map((edge) => edge.id));
          onRemoveEdges(flow.edges.filter((edge) => deletedKeys.has(edgeKey(edge))));
        }}
        onNodeClick={(_event, node) => {
          if (canEdit) onSelectNode(node.id);
        }}
        onPaneClick={() => {
          setConnectionError(undefined);
          if (canEdit) onSelectNode(undefined);
        }}
        onConnect={(connection) => {
          if (canEdit) handleConnect(connection);
        }}
        nodesDraggable={canEdit}
        elementsSelectable={canEdit}
        nodesConnectable={canEdit}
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
  const inputs = stringList(data.inputs);
  const outputs = stringList(data.outputs);
  return (
    <div className={selected ? 'designer-step is-selected' : 'designer-step'}>
      {outputs.map((handle, index) => (
        <Handle
          key={handle}
          type="source"
          position={Position.Right}
          id={handle}
          className="designer-handle"
          title={handle === WHOLE_HANDLE ? 'whole output' : handle}
          style={{ top: `${((index + 1) / (outputs.length + 1)) * 100}%` }}
        />
      ))}
      {inputs.map((handle, index) => (
        <Handle
          key={handle}
          type="target"
          position={Position.Left}
          id={handle}
          className="designer-handle"
          title={handle}
          style={{ top: `${((index + 1) / (inputs.length + 1)) * 100}%` }}
        />
      ))}
      <span className="designer-step-label">{label}</span>
      <span className="designer-step-detail">{detail}</span>
    </div>
  );
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
