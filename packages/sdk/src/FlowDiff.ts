import type { Flow, FlowEdge, FlowNode, Trigger } from './Flow';

interface NodeChange {
  readonly id: string;
  readonly before: FlowNode;
  readonly after: FlowNode;
}

/** The structured difference between two flow documents: what changing one adds, removes
 * and changes against the other. Nodes and edges compare by id; an edge never "changes",
 * only moves. */
export interface FlowDiff {
  /** True when no document exists to compare against: the flow is new. */
  readonly isNew: boolean;
  readonly name: { readonly before: string | undefined; readonly after: string };
  readonly isNameChanged: boolean;
  readonly description: {
    readonly before: string | undefined;
    readonly after: string | undefined;
  };
  readonly isDescriptionChanged: boolean;
  readonly trigger: { readonly before: Trigger | undefined; readonly after: Trigger };
  readonly isTriggerChanged: boolean;
  readonly addedNodes: readonly FlowNode[];
  readonly removedNodes: readonly FlowNode[];
  readonly changedNodes: readonly NodeChange[];
  readonly addedEdges: readonly FlowEdge[];
  readonly removedEdges: readonly FlowEdge[];
}

export function diffFlows(before: Flow | undefined, after: Flow): FlowDiff {
  if (before === undefined) {
    return {
      isNew: true,
      name: { before: undefined, after: after.name },
      isNameChanged: true,
      description: { before: undefined, after: after.description },
      isDescriptionChanged: after.description !== undefined,
      trigger: { before: undefined, after: after.trigger },
      isTriggerChanged: true,
      addedNodes: [...after.nodes],
      removedNodes: [],
      changedNodes: [],
      addedEdges: [...after.edges],
      removedEdges: [],
    };
  }
  const beforeNodes = new Map(before.nodes.map((node) => [node.id, node]));
  const afterNodes = new Map(after.nodes.map((node) => [node.id, node]));
  const changedNodes: NodeChange[] = [];
  for (const node of after.nodes) {
    const previous = beforeNodes.get(node.id);
    if (previous !== undefined && canonicalJson(previous) !== canonicalJson(node)) {
      changedNodes.push({ id: node.id, before: previous, after: node });
    }
  }
  const beforeEdges = new Set(before.edges.map(getEdgeKey));
  const afterEdges = new Set(after.edges.map(getEdgeKey));
  return {
    isNew: false,
    name: { before: before.name, after: after.name },
    isNameChanged: before.name !== after.name,
    description: { before: before.description, after: after.description },
    isDescriptionChanged: before.description !== after.description,
    trigger: { before: before.trigger, after: after.trigger },
    isTriggerChanged: canonicalJson(before.trigger) !== canonicalJson(after.trigger),
    addedNodes: after.nodes.filter((node) => !beforeNodes.has(node.id)),
    removedNodes: before.nodes.filter((node) => !afterNodes.has(node.id)),
    changedNodes,
    addedEdges: after.edges.filter((edge) => !beforeEdges.has(getEdgeKey(edge))),
    removedEdges: before.edges.filter((edge) => !afterEdges.has(getEdgeKey(edge))),
  };
}

/** The identity of an edge: its whole span — from node and output, to node and input. */
export function getEdgeKey(edge: FlowEdge): string {
  return JSON.stringify([edge.from.node, edge.from.output ?? '', edge.to.node, edge.to.input]);
}

// Key order must not read as a change: both documents are parsed JSON, and the same content
// written with keys in any order is the same content.
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const entries = Object.entries(record)
    .filter((entry) => entry[1] !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
}
