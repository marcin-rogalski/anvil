import { BINDING_PATTERN } from '@anvil/sdk';
import type { Flow, FlowEdge, FlowNode } from '@anvil/sdk';
import type { JsonSchemaNode } from '@anvil/ui';
import { edgeKey } from './connections';

export interface CapabilityEntry {
  readonly id: string;
  readonly description: string;
  readonly permissions: readonly string[];
  readonly inputSchema: unknown;
  readonly outputSchema: unknown;
}

export interface CapabilityGroup {
  readonly namespace: string;
  readonly capabilities: readonly CapabilityEntry[];
}

export function groupCapabilities(capabilities: readonly CapabilityEntry[]): CapabilityGroup[] {
  const groups = new Map<string, CapabilityEntry[]>();
  for (const capability of capabilities) {
    const dot = capability.id.indexOf('.');
    const namespace = dot === -1 ? 'other' : capability.id.slice(0, dot);
    const entries = groups.get(namespace);
    if (entries === undefined) {
      groups.set(namespace, [capability]);
    } else {
      entries.push(capability);
    }
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([namespace, entries]) => ({
      namespace,
      capabilities: [...entries].sort((left, right) => left.id.localeCompare(right.id)),
    }));
}

export function newFlowDocument(suffix: string): Flow {
  return {
    id: `flow.designer-${suffix}`,
    name: 'Untitled flow',
    trigger: { kind: 'manual' },
    nodes: [],
    edges: [],
  };
}

export function newNodeId(flow: Flow, capabilityId: string): string {
  return createNodeIdFor(
    capabilityId,
    flow.nodes.map((node) => node.id),
  );
}

export function createNodeIdFor(capabilityId: string, takenIds: readonly string[]): string {
  const dot = capabilityId.lastIndexOf('.');
  const base = dot === -1 ? capabilityId : capabilityId.slice(dot + 1);
  const taken = new Set(takenIds);
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

export function defaultParamsFor(inputSchema: unknown): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const properties = (inputSchema as JsonSchemaNode | undefined)?.properties;
  if (properties === undefined) return params;
  for (const [key, field] of Object.entries(properties)) {
    const value = defaultValueOf(field);
    if (value !== undefined) params[key] = value;
  }
  return params;
}

function defaultValueOf(field: JsonSchemaNode): unknown {
  if (field.enum !== undefined && field.enum.length > 0) return field.enum[0];
  switch (field.type) {
    case 'string':
      return '';
    case 'integer':
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'array':
      return [];
    case 'object':
      return {};
    default:
      return undefined;
  }
}

export interface FlowDetailsChange {
  readonly name: string;
  readonly description: string | undefined;
}

// A blank description is written by leaving the key out, as the schema refuses an empty one.
export function setFlowDetails(flow: Flow, change: FlowDetailsChange): Flow {
  const { description: _previous, ...rest } = flow;
  const description = change.description?.trim() ?? '';
  return description === ''
    ? { ...rest, name: change.name }
    : { ...rest, name: change.name, description };
}

export function addNode(flow: Flow, node: FlowNode): Flow {
  return { ...flow, nodes: [...flow.nodes, node] };
}

export function removeNode(flow: Flow, nodeId: string): Flow {
  return {
    ...flow,
    nodes: flow.nodes.filter((node) => node.id !== nodeId),
    edges: flow.edges.filter((edge) => edge.from.node !== nodeId && edge.to.node !== nodeId),
  };
}

export function patchNode(flow: Flow, nodeId: string, patch: Partial<FlowNode>): Flow {
  return {
    ...flow,
    nodes: flow.nodes.map((node) => (node.id === nodeId ? { ...node, ...patch } : node)),
  };
}

export function addEdge(flow: Flow, edge: FlowEdge): Flow {
  return { ...flow, edges: [...flow.edges, edge] };
}

// A document edge carries no id of its own; the key names it, and an identical duplicate
// is indistinguishable from the original, so removal takes the key, not an occurrence.
export function removeEdge(flow: Flow, edge: FlowEdge): Flow {
  const key = edgeKey(edge);
  return { ...flow, edges: flow.edges.filter((candidate) => edgeKey(candidate) !== key) };
}

// The inputs edges already deliver: the parameter form must not ask for what the graph
// supplies, and the engine's incoming record would override the form's copy anyway.
export function suppliedInputsFor(flow: Flow, nodeId: string): string[] {
  return flow.edges.filter((edge) => edge.to.node === nodeId).map((edge) => edge.to.input);
}

export function paramsForForm(
  params: Record<string, unknown> | undefined,
  supplied: readonly string[],
): Record<string, unknown> {
  const suppliedSet = new Set(supplied);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params ?? {})) {
    if (!suppliedSet.has(key)) out[key] = value;
  }
  return out;
}

export function withoutSuppliedInputs(
  schema: JsonSchemaNode,
  supplied: readonly string[],
): JsonSchemaNode {
  const suppliedSet = new Set(supplied);
  const properties: Record<string, JsonSchemaNode> = {};
  for (const [key, field] of Object.entries(schema.properties ?? {})) {
    if (!suppliedSet.has(key)) properties[key] = field;
  }
  const required = schema.required?.filter((key) => !suppliedSet.has(key));
  // exactOptionalPropertyTypes: an absent list stays absent, it is never set to undefined.
  return required === undefined ? { ...schema, properties } : { ...schema, properties, required };
}

export function isBindingValid(binding: string): boolean {
  return BINDING_PATTERN.test(binding);
}

// Blackboard honesty at design time: a consumed key no node provides fails the save gate.
export function missingProvides(flow: Flow, nodeId: string): string[] {
  const provided = new Set<string>();
  for (const node of flow.nodes) {
    for (const key of node.provides ?? []) provided.add(key);
  }
  const node = flow.nodes.find((candidate) => candidate.id === nodeId);
  return (node?.consumes ?? []).filter((key) => !provided.has(key));
}

export function parseNameList(value: string): string[] | undefined {
  const names = value
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  return names.length === 0 ? undefined : names;
}
