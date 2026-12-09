import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Edge, Node, NodeChangeset, NodeProps, XYPosition } from '@xyflow/react';
import {
  Background,
  ControlButton,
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
import { Icon } from '@anvil/ui';
import { CanvasDropContext } from './canvas/canvasDrop';
import { getPortClassName, HandlePort, NodeCard, useFoldedFields } from './canvas/designNode';
import type { DesignNodeData, PortProps } from './canvas/designNode';
import './canvas/designNode.css';
import { CursorNode, LinkDropSinkProvider } from './canvas/linkDrag';
import type { LinkDrop } from './canvas/linkDrag';
import { toCanvasGraph } from './canvasLayout';
import type { ArrangeDirection } from './canvasLayout';
import { CANVAS_FIT_PADDING } from './designerColumns';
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

interface FlowCanvasProps {
  readonly flow: Flow;
  readonly positions: Readonly<Record<string, XYPosition>>;
  readonly schemas: ReadonlyMap<string, CapabilitySchemas>;
  readonly canEdit: boolean;
  readonly selectedNodeId: string | undefined;
  readonly arrangeDirection: ArrangeDirection;
  readonly onSelectNode: (nodeId: string | undefined) => void;
  readonly onDropCapability: (capabilityId: string, position: XYPosition) => void;
  readonly onRemoveNodes: (nodeIds: readonly string[]) => void;
  readonly onConnectEdge: (edge: FlowEdge) => void;
  readonly onRemoveEdges: (edges: readonly FlowEdge[]) => void;
  readonly onConnectionProblemChange: (problem: string | undefined) => void;
  readonly onArrange: (direction: ArrangeDirection) => void;
  readonly onMoveNodes: (moved: Readonly<Record<string, XYPosition>>) => void;
}

export function FlowCanvas(props: FlowCanvasProps) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}

const nodeTypes = { design: DesignerNode, cursor: CursorNode };

// The canvas owns edges in the store; v13's setEdges only writes there when the flow was
// initialised with defaultEdges, and silently drops every edge without them.
const NO_EDGES: Edge[] = [];

const DELETE_KEYS = ['Backspace', 'Delete'];

function FlowCanvasInner({
  flow,
  positions,
  schemas,
  canEdit,
  selectedNodeId,
  arrangeDirection,
  onSelectNode,
  onDropCapability,
  onRemoveNodes,
  onConnectEdge,
  onRemoveEdges,
  onConnectionProblemChange,
  onArrange,
  onMoveNodes,
}: FlowCanvasProps) {
  const [nodes, setNodes] = useState<Node[]>([]);
  const { fitView, screenToFlowPosition, setEdges } = useReactFlow();
  const selectedRef = useRef<string | undefined>(undefined);
  const dropZone = useContext(CanvasDropContext);
  const frameRef = useRef<HTMLElement>(null);

  const onNodesChange = useCallback((changes: NodeChangeset<Node>) => {
    setNodes((current) => changes.applyTo(current));
  }, []);

  useEffect(() => {
    selectedRef.current = selectedNodeId;
  }, [selectedNodeId]);

  // The document is the source; the canvas state is a view of it. A node dropped or dragged
  // by hand keeps that spot, and every other node follows the derived layout on each re-seed.
  const [arrangeCount, setArrangeCount] = useState(0);
  const fittedArrangeCountRef = useRef(0);
  const reseed = useCallback((): void => {
    const graph = toCanvasGraph(flow, arrangeDirection);
    const nodesById = new Map(flow.nodes.map((node) => [node.id, node]));
    setNodes(() => {
      const steps = graph.nodes.map((node) => {
        const documentNode = nodesById.get(node.id);
        const handles = handlesForNode(
          documentNode,
          documentNode?.capability === undefined ? undefined : schemas.get(documentNode.capability),
        );
        return {
          id: node.id,
          type: 'design',
          position: positions[node.id] ?? node.position,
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
  }, [flow, positions, schemas, setEdges, canEdit, arrangeDirection]);

  // An arrange forgets every hand-placed spot, so the whole flow follows the layout again.
  // The fit waits for the re-seed that sees the view's new direction and cleared drops.
  const arrange = (direction: ArrangeDirection): void => {
    onArrange(direction);
    setArrangeCount((count) => count + 1);
  };

  useEffect(() => {
    reseed();
    if (arrangeCount === fittedArrangeCountRef.current) return;
    fittedArrangeCountRef.current = arrangeCount;
    // xyflow applies a fit with the next node update: the one this re-seed just queued.
    void fitView({ padding: CANVAS_FIT_PADDING });
  }, [reseed, arrangeCount, fitView]);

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
        onConnectionProblemChange(problem);
        reseed();
        return;
      }
      const flowEdge = edgeForAttempt(attempt);
      if (flowEdge !== undefined) added.push(flowEdge);
    }
    onConnectionProblemChange(undefined);
    if (removedEdges.length > 0) onRemoveEdges(removedEdges);
    for (const edge of added) onConnectEdge(edge);
  };

  return (
    <section
      ref={frameRef}
      className={canEdit ? 'designer-canvas-frame' : 'designer-canvas-frame is-readonly'}
      aria-label="Flow canvas"
    >
      <LinkDropSinkProvider value={canEdit ? commitDrop : undefined}>
        <ReactFlow
          nodes={nodes}
          defaultEdges={NO_EDGES}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStop={(_event, _node, dragged) => {
            onMoveNodes(Object.fromEntries(dragged.map((node) => [node.id, node.position])));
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
            onConnectionProblemChange(undefined);
            if (canEdit) onSelectNode(undefined);
          }}
          nodesDraggable={canEdit}
          elementsSelectable={canEdit}
          deleteKeyCode={canEdit ? DELETE_KEYS : null}
          nodesConnectable={false}
          fitView
          fitViewOptions={{ padding: CANVAS_FIT_PADDING }}
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls
            showInteractive={false}
            className="designer-canvas-controls"
            fitViewOptions={{ padding: CANVAS_FIT_PADDING }}
          >
            <ControlButton
              aria-label="Arrange left to right"
              title="Arrange left to right"
              aria-pressed={arrangeDirection === 'right'}
              onClick={() => arrange('right')}
            >
              <Icon name="arrangeRight" />
            </ControlButton>
            <ControlButton
              aria-label="Arrange top to bottom"
              title="Arrange top to bottom"
              aria-pressed={arrangeDirection === 'down'}
              onClick={() => arrange('down')}
            >
              <Icon name="arrangeDown" />
            </ControlButton>
          </Controls>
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
      Port={card.kind === 'start' ? DerivedPort : card.isEditable ? HandlePort : ConnectPort}
    />
  );
}

// The start card's links are derived from the flow, so no pointer draws one from its dot or
// lands one on it; the derived links still anchor to it.
function DerivedPort(props: PortProps) {
  return (
    <Handle
      type={props.type}
      id={props.id}
      position={props.type === 'target' ? Position.Left : Position.Right}
      isConnectable={false}
      className={getPortClassName(props)}
      style={{ top: props.topPx }}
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
