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
  useNodeConnections,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Flow, FlowEdge } from '@anvil/sdk';
import { getPortClassName, NodeCard, useFoldedFields } from './canvas/designNode';
import type { DesignNodeData, PortProps } from './canvas/designNode';
import './canvas/designNode.css';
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

// The card's data without the linked dots: the canvas derives those from its own edges.
interface NodeCardData {
  readonly kind: DesignNodeData['kind'];
  readonly label: string;
  readonly detail: string;
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  readonly isExpanded: boolean;
}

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

const nodeTypes = { design: DesignerNode };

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
      const steps = graph.nodes.map((node) => {
        const documentNode = nodesById.get(node.id);
        const handles = handlesForNode(
          documentNode,
          documentNode?.capability === undefined ? undefined : schemas.get(documentNode.capability),
        );
        return {
          id: node.id,
          type: 'design',
          position: dragged.get(node.id) ?? positions[node.id] ?? node.position,
          selected: node.id === selectedRef.current,
          data: {
            // The trigger's card is the only start; a step with no named output reads as an end.
            kind:
              handles.outputs.filter((handle) => handle !== WHOLE_HANDLE).length === 0
                ? 'end'
                : 'step',
            label: node.data.label,
            detail: node.data.detail,
            inputs: handles.inputs,
            outputs: handles.outputs,
            isExpanded: false,
          } satisfies NodeCardData,
        };
      });
      if (graph.start === undefined) return steps;
      return [
        {
          id: graph.start.id,
          type: 'design',
          position: graph.start.position,
          draggable: false,
          selectable: false,
          deletable: false,
          data: {
            kind: 'start',
            label: graph.start.data.label,
            detail: graph.start.data.detail,
            inputs: [],
            outputs: ['payload'],
            isExpanded: false,
          } satisfies NodeCardData,
        },
        ...steps,
      ];
    });
    setEdges([
      ...graph.edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: edge.label,
      })),
      // The derived start links are drawn, never stored: neither pointer can remove them.
      ...graph.derivedEdges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: edge.label,
        deletable: false,
        selectable: false,
        className: 'designer-derived-edge',
      })),
    ]);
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

function DesignerNode({ id, data, selected }: NodeProps) {
  const card = data as unknown as NodeCardData;
  const [isExpanded, toggleFields] = useFoldedFields(id, card.isExpanded);
  const connections = useNodeConnections();
  const linkedInputs = connections
    .filter((connection) => connection.target === id)
    .map((connection) => connection.targetHandle ?? '');
  const linkedOutputs = connections
    .filter((connection) => connection.source === id)
    .map((connection) => connection.sourceHandle ?? '');
  return (
    <NodeCard
      data={{ ...card, linkedInputs, linkedOutputs }}
      isSelected={selected}
      isExpanded={isExpanded}
      onToggleFields={toggleFields}
      Port={ConnectPort}
    />
  );
}

// The canvas connects its dots through React Flow; the design page's pointer drags come
// later. The dots still take the pointer: a stacked dot hides under its group.
function ConnectPort(props: PortProps) {
  return (
    <Handle
      type={props.type}
      id={props.id}
      position={props.type === 'target' ? Position.Left : Position.Right}
      className={
        props.isStacked ? getPortClassName(props) : `${getPortClassName(props)} is-interactive`
      }
      style={{ top: props.topPx }}
    />
  );
}
