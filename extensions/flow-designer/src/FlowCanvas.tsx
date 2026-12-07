import type { Edge, Node, NodeProps } from '@xyflow/react';
import { Background, Controls, ReactFlow, ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Flow } from '@anvil/sdk';
import { toCanvasGraph } from './canvasLayout';

export function FlowCanvas({ flow }: { flow: Flow }) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner flow={flow} />
    </ReactFlowProvider>
  );
}

const nodeTypes = { step: FlowStepNode };

function FlowCanvasInner({ flow }: { flow: Flow }) {
  const graph = toCanvasGraph(flow);
  // Field by field: the layout graph is the designer's own shape, and an xyflow node
  // carries fields the flow document knows nothing about.
  const nodes: Node[] = graph.nodes.map((node) => ({
    id: node.id,
    type: 'step',
    position: node.position,
    data: { label: node.data.label, detail: node.data.detail },
  }));
  const edges: Edge[] = graph.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label: edge.label,
  }));
  return (
    <div className="designer-canvas-frame">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

function FlowStepNode({ data }: NodeProps) {
  const label = typeof data.label === 'string' ? data.label : '';
  const detail = typeof data.detail === 'string' ? data.detail : '';
  return (
    <div className="designer-step">
      <span className="designer-step-label">{label}</span>
      <span className="designer-step-detail">{detail}</span>
    </div>
  );
}
