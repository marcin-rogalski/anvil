import { defineCapability } from '@anvil/sdk';
import type { Flow, FlowNode, RegisteredCapability } from '@anvil/sdk';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { CapabilityRegistryPort } from '../ports/adapters/CapabilityRegistryPort';
import { FlowGraphService } from './FlowGraphService';

class FakeRegistry implements CapabilityRegistryPort {
  readonly #capabilities = new Map<string, RegisteredCapability>();

  register(capability: RegisteredCapability): void {
    this.#capabilities.set(capability.descriptor.id, capability);
  }

  unregister(capabilityId: string): void {
    this.#capabilities.delete(capabilityId);
  }

  get(capabilityId: string): RegisteredCapability | undefined {
    return this.#capabilities.get(capabilityId);
  }

  list(): RegisteredCapability[] {
    return [...this.#capabilities.values()];
  }

  seed(...ids: string[]): void {
    for (const id of ids) {
      this.#capabilities.set(id, stub(id));
    }
  }
}

const stub = (id: string): RegisteredCapability =>
  defineCapability({
    id,
    description: `Stub capability ${id}.`,
    input: z.object({}),
    output: z.object({}),
    run: () => ({}),
  });

const node = (id: string, overrides: Partial<FlowNode> = {}): FlowNode => ({
  id,
  capability: 'test.capability',
  ...overrides,
});

const graph = (nodes: FlowNode[], edges: Flow['edges']): Flow => ({
  id: 'test.graph',
  name: 'Graph',
  trigger: { kind: 'manual' },
  nodes,
  edges,
});

const service = (...ids: string[]): FlowGraphService => {
  const registry = new FakeRegistry();
  registry.seed(...ids);
  return new FlowGraphService({ registry });
};

describe('FlowGraphService', () => {
  it('finds no problem in a sound linear graph and orders it', () => {
    const flow = graph(
      [node('a'), node('b'), node('c')],
      [
        { from: { node: 'a' }, to: { node: 'b', input: 'x' } },
        { from: { node: 'b' }, to: { node: 'c', input: 'x' } },
      ],
    );
    const graphService = service('test.capability');
    expect(graphService.findProblem(flow)).toBeUndefined();
    expect(graphService.executionOrder(flow)?.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
  });

  it('rejects a cycle and returns no order', () => {
    const flow = graph(
      [node('a'), node('b')],
      [
        { from: { node: 'a' }, to: { node: 'b', input: 'x' } },
        { from: { node: 'b' }, to: { node: 'a', input: 'x' } },
      ],
    );
    const graphService = service('test.capability');
    expect(graphService.findProblem(flow)).toBe(
      'the graph has a cycle; its nodes have no dependency order',
    );
    expect(graphService.executionOrder(flow)).toBeUndefined();
  });

  it('rejects an edge to an undeclared node', () => {
    const flow = graph([node('a')], [{ from: { node: 'a' }, to: { node: 'ghost', input: 'x' } }]);
    expect(service('test.capability').findProblem(flow)).toBe(
      'edge references undeclared node "ghost"',
    );
  });

  it('rejects a consumed key no node provides', () => {
    const flow = graph([node('a', { consumes: ['token'] })], []);
    expect(service('test.capability').findProblem(flow)).toBe(
      'node "a" consumes "token" which no node provides',
    );
  });

  it('accepts a consumed key another node provides', () => {
    const flow = graph(
      [node('a', { provides: ['token'] }), node('b', { consumes: ['token'] })],
      [],
    );
    expect(service('test.capability').findProblem(flow)).toBeUndefined();
  });

  it('rejects a node declaring both a capability and a binding', () => {
    const flow = graph([node('a', { binding: '$input.modelRef' })], []);
    expect(service('test.capability').findProblem(flow)).toBe(
      'node "a" must declare exactly one of capability or binding',
    );
  });

  it('rejects a node declaring neither', () => {
    const flow = graph([node('a', { capability: undefined })], []);
    expect(service('test.capability').findProblem(flow)).toBe(
      'node "a" must declare exactly one of capability or binding',
    );
  });

  it('rejects an unknown capability id', () => {
    const flow = graph([node('a', { capability: 'nope.missing' })], []);
    expect(service('test.capability').findProblem(flow)).toBe(
      'node "a" references unknown capability "nope.missing"',
    );
  });

  it('rejects a malformed binding', () => {
    const flow = graph([node('a', { capability: undefined, binding: 'input.modelRef' })], []);
    expect(service('test.capability').findProblem(flow)).toBe(
      'node "a" has a malformed binding "input.modelRef": expected a path like "$input.modelRef"',
    );
  });

  it('orders independent nodes by declaration, not edge order', () => {
    const flow = graph(
      [node('b'), node('a'), node('c')],
      [{ from: { node: 'c' }, to: { node: 'a', input: 'x' } }],
    );
    expect(
      service('test.capability')
        .executionOrder(flow)
        ?.map((entry) => entry.id),
    ).toEqual(['b', 'c', 'a']);
  });
});
