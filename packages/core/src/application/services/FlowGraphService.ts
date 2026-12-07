import { z } from 'zod';
import { BINDING_PATTERN, findEdgeTypeProblem } from '@anvil/sdk';
import type { Flow, FlowEdge, FlowNode, JsonSchemaFragment } from '@anvil/sdk';
import type { CapabilityRegistryPort } from '../ports/adapters/CapabilityRegistryPort';

export class FlowGraphService {
  readonly #registry: CapabilityRegistryPort;

  constructor(deps: { registry: CapabilityRegistryPort }) {
    this.#registry = deps.registry;
  }

  // The first reason this graph cannot run, or undefined when it is sound: every node
  // declares exactly one capability source, every edge endpoint is a declared node, every
  // consumed blackboard key is provided somewhere, every capability id resolves, and the
  // edges admit a dependency order.
  findProblem(flow: Flow): string | undefined {
    const nodeIds = new Set<string>();
    for (const node of flow.nodes) {
      nodeIds.add(node.id);
      if ((node.capability === undefined) === (node.binding === undefined)) {
        return `node "${node.id}" must declare exactly one of capability or binding`;
      }
      if (node.binding !== undefined && !BINDING_PATTERN.test(node.binding)) {
        return `node "${node.id}" has a malformed binding "${node.binding}": expected a path like "$input.modelRef"`;
      }
      if (node.capability !== undefined && !this.#registry.get(node.capability)) {
        return `node "${node.id}" references unknown capability "${node.capability}"`;
      }
    }
    const nodesById = new Map(flow.nodes.map((node) => [node.id, node]));
    for (const edge of flow.edges) {
      if (!nodeIds.has(edge.from.node)) {
        return `edge references undeclared node "${edge.from.node}"`;
      }
      if (!nodeIds.has(edge.to.node)) {
        return `edge references undeclared node "${edge.to.node}"`;
      }
      const typeProblem = this.#edgeTypeProblem(nodesById, edge);
      if (typeProblem !== undefined) {
        return typeProblem;
      }
    }
    const provided = new Set<string>();
    for (const node of flow.nodes) {
      for (const key of node.provides ?? []) {
        provided.add(key);
      }
    }
    for (const node of flow.nodes) {
      for (const key of node.consumes ?? []) {
        if (!provided.has(key)) {
          return `node "${node.id}" consumes "${key}" which no node provides`;
        }
      }
    }
    if (this.#topologicalOrder(flow) === undefined) {
      return 'the graph has a cycle; its nodes have no dependency order';
    }
    return undefined;
  }

  // A binding node resolves its capability at runtime, so its edges prove nothing here;
  // the designer pre-validates a connection with this same comparison over these schemas.
  #edgeTypeProblem(nodesById: Map<string, FlowNode>, edge: FlowEdge): string | undefined {
    const fromCapabilityId = nodesById.get(edge.from.node)?.capability;
    const toCapabilityId = nodesById.get(edge.to.node)?.capability;
    if (fromCapabilityId === undefined || toCapabilityId === undefined) {
      return undefined;
    }
    const produced = this.#registry.get(fromCapabilityId)?.descriptor.outputSchema;
    const consumed = this.#registry.get(toCapabilityId)?.descriptor.inputSchema;
    if (produced === undefined || consumed === undefined) {
      return undefined;
    }
    return findEdgeTypeProblem({
      produced: z.toJSONSchema(produced) as JsonSchemaFragment,
      producedField: edge.from.output,
      consumed: z.toJSONSchema(consumed) as JsonSchemaFragment,
      consumedField: edge.to.input,
      fromLabel: `node "${edge.from.node}"`,
      toLabel: `node "${edge.to.node}"`,
    });
  }

  // The nodes in dependency order, or undefined when the edges admit none.
  executionOrder(flow: Flow): FlowNode[] | undefined {
    return this.#topologicalOrder(flow);
  }

  // Kahn's algorithm: repeatedly take a node whose inbound edges are all satisfied;
  // declaration order breaks ties, so two runs of one graph agree.
  #topologicalOrder(flow: Flow): FlowNode[] | undefined {
    const indegree = new Map<string, number>();
    const dependents = new Map<string, string[]>();
    const nodesById = new Map<string, FlowNode>();
    for (const node of flow.nodes) {
      indegree.set(node.id, 0);
      dependents.set(node.id, []);
      nodesById.set(node.id, node);
    }
    for (const edge of flow.edges) {
      indegree.set(edge.to.node, (indegree.get(edge.to.node) ?? 0) + 1);
      dependents.get(edge.from.node)?.push(edge.to.node);
    }
    const queue = flow.nodes
      .filter((node) => (indegree.get(node.id) ?? 0) === 0)
      .map((node) => node.id);
    const order: FlowNode[] = [];
    let head = 0;
    while (head < queue.length) {
      const id = queue[head];
      if (id === undefined) {
        break;
      }
      head += 1;
      const node = nodesById.get(id);
      if (node) {
        order.push(node);
      }
      for (const dependent of dependents.get(id) ?? []) {
        const remaining = (indegree.get(dependent) ?? 0) - 1;
        indegree.set(dependent, remaining);
        if (remaining === 0) {
          queue.push(dependent);
        }
      }
    }
    return order.length === flow.nodes.length ? order : undefined;
  }
}
