import type { Flow } from '@anvil/sdk';
import { edgeKey, WHOLE_HANDLE } from './connections';

export type FlowStatusFilter = 'all' | 'active' | 'proposed' | 'inactive';

export interface FlowListItem {
  readonly flowId: string;
  readonly name: string;
  readonly description?: string | undefined;
  readonly status: 'active' | 'proposed' | 'inactive';
  readonly triggerKind: string;
}

interface CanvasNode {
  readonly id: string;
  readonly position: { x: number; y: number };
  readonly data: { label: string; detail: string };
}

interface CanvasEdge {
  readonly id: string;
  readonly source: string;
  /** The dot the edge leaves on; absent on the derived start links, which no pointer grabs. */
  readonly sourceHandle?: string;
  readonly target: string;
  readonly targetHandle?: string;
  readonly label: string;
}

export interface CanvasGraph {
  readonly nodes: readonly CanvasNode[];
  readonly edges: readonly CanvasEdge[];
  /** The trigger's card, pinned one column left of the roots; undefined for an empty flow. */
  readonly start: CanvasNode | undefined;
  /** The start links to every step with no inbound edge: drawn, never stored. */
  readonly derivedEdges: readonly CanvasEdge[];
}

// A document node may well be called "start"; the trigger's card cannot collide with one.
export const TRIGGER_NODE_ID = '__start';

export type ArrangeDirection = 'right' | 'down';

const COLUMN_WIDTH = 280;
const ROW_HEIGHT = 140;
// Cards are taller than a row once their fields show; a layer going down leaves room for them.
const LAYER_HEIGHT = 220;

export function filterFlows<T extends FlowListItem>(
  flows: readonly T[],
  filter: { search: string; status: FlowStatusFilter },
): T[] {
  const needle = filter.search.trim().toLowerCase();
  return flows.filter((flow) => {
    if (filter.status !== 'all' && flow.status !== filter.status) return false;
    if (needle.length === 0) return true;
    return flow.name.toLowerCase().includes(needle) || flow.flowId.toLowerCase().includes(needle);
  });
}

// Flow documents carry no positions: the layout derives from the graph's shape, so the
// same document always opens the same way and reopening a flow never moves a node.
export function toCanvasGraph(flow: Flow, direction: ArrangeDirection = 'right'): CanvasGraph {
  const placeAt = (depth: number, rank: number) =>
    direction === 'down'
      ? { x: rank * COLUMN_WIDTH, y: depth * LAYER_HEIGHT }
      : { x: depth * COLUMN_WIDTH, y: rank * ROW_HEIGHT };
  const depths = layoutDepths(flow);
  const nodesById = new Map(flow.nodes.map((node) => [node.id, node]));
  const columns = new Map<number, string[]>();
  for (const node of nodesById.values()) {
    const depth = depths.get(node.id) ?? 0;
    const column = columns.get(depth);
    if (column === undefined) {
      columns.set(depth, [node.id]);
    } else {
      column.push(node.id);
    }
  }
  const nodes: CanvasNode[] = [];
  for (const depth of [...columns.keys()].sort((left, right) => left - right)) {
    const column = [...(columns.get(depth) ?? [])].sort((left, right) => left.localeCompare(right));
    column.forEach((nodeId, row) => {
      const node = nodesById.get(nodeId);
      nodes.push({
        id: nodeId,
        position: placeAt(depth, row),
        data: { label: nodeId, detail: node?.capability ?? node?.binding ?? 'step' },
      });
    });
  }
  const edges: CanvasEdge[] = flow.edges
    .filter((edge) => nodesById.has(edge.from.node) && nodesById.has(edge.to.node))
    .map((edge) => ({
      id: edgeKey(edge),
      source: edge.from.node,
      // An absent output is the whole output, the same reading the engine's walk takes.
      sourceHandle: edge.from.output ?? WHOLE_HANDLE,
      target: edge.to.node,
      targetHandle: edge.to.input,
      label: edge.from.output ?? edge.to.input,
    }));
  const roots = nodes.filter((node) => !edges.some((edge) => edge.target === node.id));
  const derivedEdges: CanvasEdge[] = roots.map((node) => ({
    id: `derived:${TRIGGER_NODE_ID}->${node.id}`,
    source: TRIGGER_NODE_ID,
    target: node.id,
    label: '',
  }));
  const firstLayerSize = nodes.filter((node) => (depths.get(node.id) ?? 0) === 0).length;
  const start: CanvasNode | undefined =
    nodes.length === 0
      ? undefined
      : {
          id: TRIGGER_NODE_ID,
          position: placeAt(-1, (firstLayerSize - 1) / 2),
          data: { label: 'Start', detail: flow.trigger.kind },
        };
  return { nodes, edges, start, derivedEdges };
}

// Longest-path depth over unique edges: a node sits one column right of its deepest
// predecessor. A cycle never drains, so its nodes keep depth 0 — the save gate refuses
// cycles; the designer still has to draw a broken document without hanging.
function layoutDepths(flow: Flow): Map<string, number> {
  const ids = [...new Set(flow.nodes.map((node) => node.id))];
  const outgoing = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]));
  const inDegree = new Map<string, number>(ids.map((id) => [id, 0]));
  const depths = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const edge of flow.edges) {
    const targets = outgoing.get(edge.from.node);
    if (targets === undefined || !outgoing.has(edge.to.node)) continue;
    if (targets.has(edge.to.node)) continue;
    targets.add(edge.to.node);
    inDegree.set(edge.to.node, (inDegree.get(edge.to.node) ?? 0) + 1);
  }
  const queue = ids.filter((id) => (inDegree.get(id) ?? 0) === 0);
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    for (const next of outgoing.get(current) ?? []) {
      depths.set(next, Math.max(depths.get(next) ?? 0, (depths.get(current) ?? 0) + 1));
      const left = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, left);
      if (left === 0) queue.push(next);
    }
  }
  return depths;
}
