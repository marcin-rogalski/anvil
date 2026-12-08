import type { NodeTypes, OnSelectionChangeParams } from '@xyflow/react';
import { Background, Controls, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { useCallback, useContext, useEffect, useRef } from 'react';
import { CANVAS_FIT_PADDING } from '../designerColumns';
import { CanvasDropContext } from './canvasDrop';
import type { DesignNodeData } from './designNode';
import { CanvasNode } from './designNode';
import type { Fragment } from './fragments';
import { createNodeFromCapability } from './fragments';
import { CursorNode } from './linkDrag';

const DELETE_KEYS = ['Backspace', 'Delete'];

const NODE_TYPES: NodeTypes = { design: CanvasNode, cursor: CursorNode } as NodeTypes;

interface DesignFrameProps {
  readonly fragment: Fragment;
  readonly isExpanded: boolean;
  readonly isInteractive: boolean;
  readonly onSelectNode?: ((node: DesignNodeData | undefined) => void) | undefined;
}

export function DesignFrame(props: DesignFrameProps) {
  return (
    <ReactFlowProvider>
      <DesignFrameFlow {...props} />
    </ReactFlowProvider>
  );
}

function DesignFrameFlow({ fragment, isExpanded, isInteractive, onSelectNode }: DesignFrameProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const dropZone = useContext(CanvasDropContext);
  const { addNodes, getNodes, screenToFlowPosition } = useReactFlow();
  useEffect(() => {
    const element = frameRef.current;
    if (!isInteractive || dropZone === undefined || element === null) return;
    return dropZone.registerTarget({
      element,
      addCapabilityAt: (capabilityId, screenPoint) => {
        const node = createNodeFromCapability(
          capabilityId,
          getNodes().map((existing) => existing.id),
          screenToFlowPosition(screenPoint),
        );
        if (node !== undefined) addNodes(node);
      },
    });
  }, [addNodes, dropZone, getNodes, isInteractive, screenToFlowPosition]);
  // React Flow re-subscribes on every new handler, so it must keep its identity.
  const selectNode = useCallback(
    ({ nodes }: OnSelectionChangeParams) => {
      const [node] = nodes;
      onSelectNode?.(
        nodes.length === 1 && node?.type === 'design' ? (node.data as DesignNodeData) : undefined,
      );
    },
    [onSelectNode],
  );
  return (
    <div
      className={isInteractive ? 'designer-canvas-frame is-interactive' : 'designer-canvas-frame'}
      ref={frameRef}
    >
      <ReactFlow
        defaultNodes={fragment.nodes.map((node) => ({
          ...node,
          data: { ...node.data, isExpanded },
        }))}
        defaultEdges={[...fragment.edges]}
        nodeTypes={NODE_TYPES}
        nodesDraggable={isInteractive}
        nodesConnectable={false}
        elementsSelectable={isInteractive}
        panOnDrag={isInteractive}
        zoomOnScroll={false}
        preventScrolling={false}
        fitView
        minZoom={0.2}
        fitViewOptions={{ maxZoom: 1, padding: isInteractive ? CANVAS_FIT_PADDING : 0.15 }}
        proOptions={{ hideAttribution: true }}
        deleteKeyCode={isInteractive ? DELETE_KEYS : null}
        onSelectionChange={selectNode}
      >
        <Background />
        {isInteractive ? (
          <Controls
            showInteractive={false}
            className="designer-canvas-controls"
            fitViewOptions={{ maxZoom: 1, padding: CANVAS_FIT_PADDING }}
          />
        ) : null}
      </ReactFlow>
    </div>
  );
}
