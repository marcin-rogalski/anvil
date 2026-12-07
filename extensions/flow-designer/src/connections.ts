import { findEdgeTypeProblem } from '@anvil/sdk';
import type { Flow, FlowEdge, FlowNode, JsonSchemaFragment } from '@anvil/sdk';

// The handle an edge uses when it carries a node's whole output instead of one named
// field. Property names never collide with it in practice; the engine's walk treats an
// absent output as the whole value either way.
export const WHOLE_HANDLE = '__whole';

export interface CapabilitySchemas {
  readonly input: unknown;
  readonly output: unknown;
}

export interface NodeHandles {
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
}

export interface ConnectionAttempt {
  readonly source: string;
  readonly sourceHandle: string | null;
  readonly target: string;
  readonly targetHandle: string | null;
}

// A binding walks the incoming record, so "$input.modelRef" means the node needs an edge
// delivering under "modelRef"; anything else ("$fact.*") asks of nothing at design time.
export function bindingInputRoots(binding: string): string[] {
  const prefix = '$input.';
  if (!binding.startsWith(prefix)) return [];
  const root = binding.slice(prefix.length).split('.')[0] ?? '';
  return root.length === 0 ? [] : [root];
}

export function handlesForNode(
  node: FlowNode | undefined,
  schemas: CapabilitySchemas | undefined,
): NodeHandles {
  if (node === undefined) {
    return { inputs: [], outputs: [] };
  }
  if (node.binding !== undefined) {
    return { inputs: bindingInputRoots(node.binding), outputs: [WHOLE_HANDLE] };
  }
  // The channel carries the schemas as serialised JSON; the comparison reads that shape.
  const input = schemas?.input as JsonSchemaFragment | undefined;
  const output = schemas?.output as JsonSchemaFragment | undefined;
  const inputs = Object.keys(input?.properties ?? {});
  const fields = Object.keys(output?.properties ?? {});
  const outputs = fields.length === 0 ? [WHOLE_HANDLE] : [...fields, WHOLE_HANDLE];
  return { inputs, outputs };
}

export function edgeKey(edge: FlowEdge): string {
  return `${edge.from.node}__${edge.from.output ?? ''}__${edge.to.node}.${edge.to.input}`;
}

// The first reason this connection cannot be drawn, or undefined when it can: the shared
// comparison the engine runs at save and at run start — design time and runtime, one
// definition. A binding's side proves nothing, exactly as the engine treats it.
export function findConnectionProblem(
  flow: Flow,
  schemas: ReadonlyMap<string, CapabilitySchemas>,
  attempt: ConnectionAttempt,
): string | undefined {
  const sourceNode = flow.nodes.find((node) => node.id === attempt.source);
  const targetNode = flow.nodes.find((node) => node.id === attempt.target);
  if (sourceNode === undefined || targetNode === undefined) {
    return 'the connection points at a node that is not on the canvas';
  }
  if (attempt.targetHandle === null || attempt.targetHandle.length === 0) {
    return `node "${attempt.target}" offers no input field for this connection`;
  }
  const produced =
    sourceNode.binding === undefined
      ? (schemas.get(sourceNode.capability ?? '')?.output as JsonSchemaFragment | undefined)
      : undefined;
  const consumed =
    targetNode.binding === undefined
      ? (schemas.get(targetNode.capability ?? '')?.input as JsonSchemaFragment | undefined)
      : undefined;
  return findEdgeTypeProblem({
    produced,
    producedField:
      attempt.sourceHandle === null || attempt.sourceHandle === WHOLE_HANDLE
        ? undefined
        : attempt.sourceHandle,
    consumed,
    consumedField: attempt.targetHandle,
    fromLabel: `node "${attempt.source}"`,
    toLabel: `node "${attempt.target}"`,
  });
}

export function edgeForAttempt(attempt: ConnectionAttempt): FlowEdge | undefined {
  if (attempt.targetHandle === null || attempt.targetHandle.length === 0) {
    return undefined;
  }
  return {
    from: {
      node: attempt.source,
      output:
        attempt.sourceHandle === null || attempt.sourceHandle === WHOLE_HANDLE
          ? undefined
          : attempt.sourceHandle,
    },
    to: { node: attempt.target, input: attempt.targetHandle },
  };
}
