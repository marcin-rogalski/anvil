import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Edge, Node, NodeChangeset, NodeProps, XYPosition } from '@xyflow/react';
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
import { CanvasDropContext } from './canvas/canvasDrop';
import { getPortClassName, HandlePort, NodeCard, useFoldedFields } from './canvas/designNode';
import type { DesignNodeData, PortProps } from './canvas/designNode';
import './canvas/designNode.css';
import { CursorNode, LinkDropSinkProvider } from './canvas/linkDrag';
import type { LinkDrop } from './canvas/linkDrag';
import { toCanvasGraph } from './canvasLayout';
import {
  edgeForAttempt,
  edgeKey,
  findConnectionProblem,
  handlesForNode,
  WHOLE_HANDLE,
} from './connections';
import type { CapabilitySchemas, ConnectionAttempt } from './connections';

// The card's data without the linked dots: the canvas derives those from its own edges.
interface NodeCardData {
  readonly kind: DesignNodeData['kind'];
  readonly label: string;
  readonly detail: string;
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  readonly isExpanded: boolean;
  readonly isEditable: boolean;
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

const nodeTypes = { design: DesignerNode, cursor: CursorNode };

// The canvas owns edges in the store; v13's setEdges only writes there when the flow was
// initialised with defaultEdges, and silently drops every edge without them.
const NO_EDGES: Edge[] = [];

const DELETE_KEYS = ['Backspace', 'Delete'];

// The fit keeps the graph clear of the floating flow list: 276 = its 260px width plus a gap.
const FIT_PADDING = { left: 276, right: 16, top: 16, bottom: 16 };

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
  const [connectionError, setConnectionError] = useState<string | undefined>(undefined);
  const { screenToFlowPosition, setEdges } = useReactFlow();
  const selectedRef = useRef<string | undefined>(undefined);
  // The nodes the user moved by hand keep that spot; every other node follows the derived
  // layout on each re-seed, so a committed link or a new node re-arranges the graph.
  const movedRef = useRef<ReadonlySet<string>>(new Set());
  const dropZone = useContext(CanvasDropContext);
  const frameRef = useRef<HTMLElement>(null);

  const onNodesChange = useCallback((changes: NodeChangeset<Node>) => {
    setNodes((current) => changes.applyTo(current));
  }, []);

  useEffect(() => {
    selectedRef.current = selectedNodeId;
  }, [selectedNodeId]);

  // The document is the source; the canvas state is a view of it. A re-seed keeps
  // wherever a node was dragged (local state first), then a dropped placement, then
  // the derived layout — positions are ephemeral and never enter the document.
  const reseed = useCallback((): void => {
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
          position: movedRef.current.has(node.id)
            ? (dragged.get(node.id) ?? node.position)
            : (positions[node.id] ?? node.position),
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
            isEditable: canEdit,
          } satisfies NodeCardData,
        };
      });
      if (graph.start === undefined) return steps;
      return [
        {
          id: graph.start.id,
          type: 'design',
          position: graph.start.position,
          selected: graph.start.id === selectedRef.current,
          draggable: false,
          deletable: false,
          data: {
            kind: 'start',
            label: graph.start.data.label,
            detail: graph.start.data.detail,
            inputs: [],
            outputs: ['payload'],
            isExpanded: false,
            isEditable: canEdit,
          } satisfies NodeCardData,
        },
        ...steps,
      ];
    });
    setEdges([
      ...graph.edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        sourceHandle: edge.sourceHandle ?? null,
        target: edge.target,
        targetHandle: edge.targetHandle ?? null,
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
  }, [flow, positions, schemas, setEdges, canEdit]);

  useEffect(() => {
    reseed();
  }, [reseed]);

  useEffect(() => {
    const element = frameRef.current;
    if (!canEdit || dropZone === undefined || element === null) return;
    return dropZone.registerTarget({
      element,
      addCapabilityAt: (capabilityId, screenPoint) => {
        onDropCapability(capabilityId, screenToFlowPosition(screenPoint));
      },
    });
  }, [canEdit, dropZone, onDropCapability, screenToFlowPosition]);

  // A pointer drop commits through the document: every landing runs the shared comparison,
  // and a refusal shows its reason and puts the canvas back to the document.
  const commitDrop = (drop: LinkDrop): void => {
    const attemptOf = (edge: Edge): ConnectionAttempt => ({
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? null,
      target: edge.target,
      targetHandle: edge.targetHandle ?? null,
    });
    const staleKeys = new Set([...drop.removed, ...drop.moved.map((move) => move.fromId)]);
    const removedEdges = flow.edges.filter((edge) => staleKeys.has(edgeKey(edge)));
    const added: FlowEdge[] = [];
    for (const edge of [...drop.added, ...drop.moved.map((move) => move.edge)]) {
      const attempt = attemptOf(edge);
      const problem = findConnectionProblem(flow, schemas, attempt);
      if (problem !== undefined) {
        setConnectionError(problem);
        reseed();
        return;
      }
      const flowEdge = edgeForAttempt(attempt);
      if (flowEdge !== undefined) added.push(flowEdge);
    }
    setConnectionError(undefined);
    if (removedEdges.length > 0) onRemoveEdges(removedEdges);
    for (const edge of added) onConnectEdge(edge);
  };

  return (
    <section
      ref={frameRef}
      className={canEdit ? 'designer-canvas-frame' : 'designer-canvas-frame is-readonly'}
      aria-label="Flow canvas"
    >
      {connectionError === undefined ? null : (
        <p className="designer-connection-error" role="alert">
          {connectionError}
        </p>
      )}
      <LinkDropSinkProvider value={canEdit ? commitDrop : undefined}>
        <ReactFlow
          nodes={nodes}
          defaultEdges={NO_EDGES}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStop={(_event, node) => {
            movedRef.current = new Set(movedRef.current).add(node.id);
          }}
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
          nodesDraggable={canEdit}
          elementsSelectable={canEdit}
          deleteKeyCode={canEdit ? DELETE_KEYS : null}
          nodesConnectable={false}
          fitView
          fitViewOptions={{ padding: FIT_PADDING }}
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls
            showInteractive={false}
            className="designer-canvas-controls"
            fitViewOptions={{ padding: FIT_PADDING }}
          />
        </ReactFlow>
      </LinkDropSinkProvider>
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
      Port={card.isEditable ? HandlePort : ConnectPort}
    />
  );
}

// A read-only flow's dots: drawn like the design's, but no pointer takes them.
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
