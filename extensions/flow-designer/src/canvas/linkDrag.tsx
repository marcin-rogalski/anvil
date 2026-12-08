import { createContext, useContext } from 'react';
import type { Edge, XYPosition } from '@xyflow/react';
import { Handle, Position, useReactFlow } from '@xyflow/react';
import type { PointerEvent } from 'react';

const CURSOR_NODE_ID = 'link-cursor';
const DRAFT_EDGE_ID = 'link-draft';
const DROP_RADIUS_PX = 14;
const DRAG_THRESHOLD_PX = 4;
// In step with the hold ring's animation in designNode.css.
const HOLD_MS = 1000;

type PortType = 'source' | 'target';

interface LinkEnd {
  readonly nodeId: string;
  readonly type: PortType;
  readonly fieldIds: readonly string[];
}

interface PortAddress {
  readonly nodeId: string;
  readonly handleId: string;
}

export function listGrabbedEdgeIds(edges: readonly Edge[], end: LinkEnd): ReadonlySet<string> {
  return new Set(edges.filter((edge) => isEdgeAt(edge, end)).map((edge) => edge.id));
}

export function pointEdgesAt(
  edges: readonly Edge[],
  edgeIds: ReadonlySet<string>,
  type: PortType,
  port: PortAddress,
): Edge[] {
  return edges.map((edge) => {
    if (!edgeIds.has(edge.id)) return edge;
    return type === 'source'
      ? { ...edge, source: port.nodeId, sourceHandle: port.handleId }
      : { ...edge, target: port.nodeId, targetHandle: port.handleId };
  });
}

/** The field a dot takes a link on: its first free field, or its first when all are taken. */
export function pickFieldFor(edges: readonly Edge[], end: LinkEnd): string | undefined {
  const isTaken = (fieldId: string) =>
    edges.some((edge) => isEdgeAt(edge, { ...end, fieldIds: [fieldId] }));
  return end.fieldIds.find((fieldId) => !isTaken(fieldId)) ?? end.fieldIds[0];
}

/** An input takes one link: a link that lands on a used input displaces the one already there. */
export function removeDisplacedLinks(
  edges: readonly Edge[],
  landedIds: ReadonlySet<string>,
): Edge[] {
  const inputKey = (edge: Edge) => `${edge.target}\u0000${edge.targetHandle ?? ''}`;
  const keeperByInput = new Map<string, string>();
  for (const edge of edges) {
    if (landedIds.has(edge.id) && !keeperByInput.has(inputKey(edge))) {
      keeperByInput.set(inputKey(edge), edge.id);
    }
  }
  return edges.filter((edge) => {
    const keeper = keeperByInput.get(inputKey(edge));
    return keeper === undefined || keeper === edge.id;
  });
}

export function createLinkId(
  edge: Pick<Edge, 'source' | 'sourceHandle' | 'target' | 'targetHandle'>,
) {
  return `${edge.source}.${edge.sourceHandle ?? ''}->${edge.target}.${edge.targetHandle ?? ''}`;
}

function isEdgeAt(edge: Edge, end: LinkEnd): boolean {
  return end.type === 'source'
    ? edge.source === end.nodeId && end.fieldIds.includes(edge.sourceHandle ?? '')
    : edge.target === end.nodeId && end.fieldIds.includes(edge.targetHandle ?? '');
}

function getOppositeType(type: PortType): PortType {
  return type === 'source' ? 'target' : 'source';
}

type DragMode = 'move' | 'draw';

// What a drop changed on the canvas, for a surface that keeps its edges in a document.
export interface LinkDrop {
  readonly added: readonly Edge[];
  readonly moved: readonly { readonly fromId: string; readonly edge: Edge }[];
  readonly removed: readonly string[];
}

type LinkDropSink = (drop: LinkDrop) => void;

// The design page keeps its edges in the canvas; the real canvas keeps them in the document
// and commits each drop through this context, which stays undefined without a provider.
const LinkDropSinkContext = createContext<LinkDropSink | undefined>(undefined);

export const LinkDropSinkProvider = LinkDropSinkContext.Provider;

/** The edges a drop leaves behind, computed apart from the canvas so a refusal can refuse. */
export function applyDrop(
  current: readonly Edge[],
  mode: DragMode,
  end: LinkEnd,
  grabbedIds: ReadonlySet<string>,
  dropType: PortType,
  port: (PortAddress & { readonly fieldIds: readonly string[] }) | undefined,
): Edge[] {
  if (mode === 'move') {
    if (port === undefined) return current.filter((edge) => !grabbedIds.has(edge.id));
    const moved = pointEdgesAt(current, grabbedIds, end.type, {
      nodeId: port.nodeId,
      handleId: pickFieldFor(current, { ...port, type: dropType }) ?? '',
    });
    return removeDisplacedLinks(moved, grabbedIds);
  }
  const draft = current.find((edge) => edge.id === DRAFT_EDGE_ID);
  const rest = current.filter((edge) => edge.id !== DRAFT_EDGE_ID);
  if (draft === undefined || port === undefined || port.nodeId === end.nodeId) return rest;
  const landed = pointEdgesAt([draft], new Set([DRAFT_EDGE_ID]), dropType, {
    nodeId: port.nodeId,
    handleId: pickFieldFor(rest, { ...port, type: dropType }) ?? '',
  })[0];
  if (landed === undefined) return rest;
  const link = linkBetween(
    { nodeId: landed.source, handleId: landed.sourceHandle ?? '' },
    { nodeId: landed.target, handleId: landed.targetHandle ?? '' },
  );
  return removeDisplacedLinks(
    [...rest.filter((edge) => edge.id !== link.id), link],
    new Set([link.id]),
  );
}

/** The delta between two canvas edge sets: what a drop added, moved and removed. */
export function diffDrop(before: readonly Edge[], after: readonly Edge[]): LinkDrop {
  const beforeById = new Map(before.map((edge) => [edge.id, edge]));
  const afterById = new Map(after.map((edge) => [edge.id, edge]));
  const isDraft = (edge: Edge): boolean => edge.id === DRAFT_EDGE_ID;
  const added = after.filter((edge) => !isDraft(edge) && !beforeById.has(edge.id));
  const removed = before
    .filter((edge) => !isDraft(edge) && !afterById.has(edge.id))
    .map((edge) => edge.id);
  const moved = after.flatMap((edge) => {
    const previous = beforeById.get(edge.id);
    if (previous === undefined || sameEnds(previous, edge)) return [];
    return [{ fromId: edge.id, edge }];
  });
  return { added, moved, removed };
}

function sameEnds(a: Edge, b: Edge): boolean {
  return (
    a.source === b.source &&
    a.sourceHandle === b.sourceHandle &&
    a.target === b.target &&
    a.targetHandle === b.targetHandle
  );
}

/**
 * Drags links from a dot. A linked dot lifts its links: on a dot of the same side they move
 * there, anywhere else they go. An empty dot, or an output held still for HOLD_MS, draws a new link.
 */
export function useLinkDrag(): (event: PointerEvent<HTMLElement>, end: LinkEnd) => void {
  const { addNodes, getEdges, screenToFlowPosition, setEdges, setNodes, updateNode } =
    useReactFlow();
  const sink = useContext(LinkDropSinkContext);

  const beginDrag = (
    frame: HTMLElement,
    end: LinkEnd,
    mode: DragMode,
    pointer: XYPosition,
  ): ((drop: XYPosition) => void) => {
    const edges = getEdges();
    const grabbedIds = mode === 'move' ? listGrabbedEdgeIds(edges, end) : new Set<string>();
    const dropType = mode === 'move' ? end.type : getOppositeType(end.type);
    addNodes({
      id: CURSOR_NODE_ID,
      type: 'cursor',
      position: screenToFlowPosition(pointer),
      data: {},
      draggable: false,
      selectable: false,
      deletable: false,
    });
    const cursorEnd: PortAddress = {
      nodeId: CURSOR_NODE_ID,
      handleId: dropType === 'source' ? 'out' : 'in',
    };
    if (mode === 'move') {
      setEdges((current) => pointEdgesAt(current, grabbedIds, end.type, cursorEnd));
    } else {
      const fixedEnd = { nodeId: end.nodeId, handleId: pickFieldFor(edges, end) ?? '' };
      const draft = linkBetween(
        end.type === 'source' ? fixedEnd : cursorEnd,
        end.type === 'source' ? cursorEnd : fixedEnd,
      );
      setEdges((current) => [
        ...current,
        { ...draft, id: DRAFT_EDGE_ID, selectable: false, deletable: false },
      ]);
    }
    frame.dataset.linkDrop = dropType;

    return (drop) => {
      delete frame.dataset.linkDrop;
      const port = findPortNear(frame, drop, dropType);
      const current = getEdges();
      const result = applyDrop(current, mode, end, grabbedIds, dropType, port);
      setEdges(result);
      const landed = diffDrop(current, result);
      if (landed.added.length > 0 || landed.moved.length > 0 || landed.removed.length > 0) {
        sink?.(landed);
      }
      setNodes((nodes) => nodes.filter((node) => node.id !== CURSOR_NODE_ID));
      restDotAt(drop);
    };
  };

  return (event, end) => {
    const frame = event.currentTarget.closest<HTMLElement>('.react-flow');
    const dot = event.currentTarget;
    if (event.button !== 0 || frame === null) return;
    event.preventDefault();
    const pressedAt = { x: event.clientX, y: event.clientY };
    let pointer = pressedAt;
    let finish: ((drop: XYPosition) => void) | undefined;
    const hasLinks = listGrabbedEdgeIds(getEdges(), end).size > 0;
    const holdTimer =
      hasLinks && end.type === 'source'
        ? window.setTimeout(() => {
            delete dot.dataset.holding;
            finish = beginDrag(frame, end, 'draw', pointer);
          }, HOLD_MS)
        : undefined;
    if (holdTimer !== undefined) dot.dataset.holding = '';
    const stopHold = (): void => {
      window.clearTimeout(holdTimer);
      delete dot.dataset.holding;
    };

    const onMove = (moveEvent: globalThis.PointerEvent): void => {
      pointer = { x: moveEvent.clientX, y: moveEvent.clientY };
      if (finish === undefined) {
        if (Math.hypot(pointer.x - pressedAt.x, pointer.y - pressedAt.y) < DRAG_THRESHOLD_PX) {
          return;
        }
        stopHold();
        finish = beginDrag(frame, end, hasLinks ? 'move' : 'draw', pointer);
      }
      updateNode(CURSOR_NODE_ID, { position: screenToFlowPosition(pointer) });
    };
    const onUp = (upEvent: globalThis.PointerEvent): void => {
      stopHold();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      finish?.({ x: upEvent.clientX, y: upEvent.clientY });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
}

// The dot a link lands on sits under the pointer; it stays at rest until the pointer leaves it.
function restDotAt(point: XYPosition): void {
  const dot = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('.dv-port');
  if (dot === null || dot === undefined) return;
  dot.dataset.resting = '';
  dot.addEventListener('pointerleave', () => delete dot.dataset.resting, { once: true });
}

function linkBetween(from: PortAddress, to: PortAddress): Edge {
  const link = {
    source: from.nodeId,
    sourceHandle: from.handleId,
    target: to.nodeId,
    targetHandle: to.handleId,
  };
  return { ...link, id: createLinkId(link) };
}

function findPortNear(
  frame: HTMLElement,
  pointer: XYPosition,
  type: PortType,
): (PortAddress & { readonly fieldIds: readonly string[] }) | undefined {
  const candidates = frame.querySelectorAll<HTMLElement>(`.dv-port.${type}.is-interactive`);
  for (const candidate of candidates) {
    const box = candidate.getBoundingClientRect();
    const distance = Math.hypot(
      pointer.x - (box.left + box.width / 2),
      pointer.y - (box.top + box.height / 2),
    );
    const { nodeid: nodeId, handleid: handleId, fieldIds } = candidate.dataset;
    if (distance <= DROP_RADIUS_PX && nodeId !== undefined && handleId !== undefined) {
      return { nodeId, handleId, fieldIds: fieldIds?.split(' ') ?? [handleId] };
    }
  }
  return undefined;
}

export function CursorNode() {
  return (
    <div className="dv-cursor">
      <Handle type="target" id="in" position={Position.Left} isConnectable={false} />
      <Handle type="source" id="out" position={Position.Right} isConnectable={false} />
    </div>
  );
}
