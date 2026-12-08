import { describe, expect, it } from 'vitest';
import type { Flow } from './Flow';
import { diffFlows } from './FlowDiff';

const flowAt = (overrides: Partial<Flow> = {}): Flow => ({
  id: 'demo.flow',
  name: 'Demo flow',
  trigger: { kind: 'manual' },
  nodes: [],
  edges: [],
  ...overrides,
});

describe('diffFlows', () => {
  it('reports no changes between identical documents', () => {
    const flow = flowAt({
      nodes: [{ id: 'step', capability: 'demo.echo' }],
      edges: [{ from: { node: 'a' }, to: { node: 'b', input: 'in' } }],
    });
    const diff = diffFlows(flow, flowAt(JSON.parse(JSON.stringify(flow))));
    expect(diff.isNew).toBe(false);
    expect(diff.isNameChanged).toBe(false);
    expect(diff.isTriggerChanged).toBe(false);
    expect(diff.addedNodes).toEqual([]);
    expect(diff.removedNodes).toEqual([]);
    expect(diff.changedNodes).toEqual([]);
    expect(diff.addedEdges).toEqual([]);
    expect(diff.removedEdges).toEqual([]);
  });

  it('does not read a key reorder as a changed node', () => {
    const before = flowAt({ nodes: [{ id: 'step', params: { retries: 2, timeoutMs: 50 } }] });
    const after = flowAt({ nodes: [{ id: 'step', params: { timeoutMs: 50, retries: 2 } }] });
    expect(diffFlows(before, after).changedNodes).toEqual([]);
  });

  it('marks a document with no active revision as new', () => {
    const flow = flowAt({
      nodes: [{ id: 'step', capability: 'demo.echo' }],
      edges: [{ from: { node: 'a' }, to: { node: 'b', input: 'in' } }],
    });
    const diff = diffFlows(undefined, flow);
    expect(diff.isNew).toBe(true);
    expect(diff.name).toEqual({ before: undefined, after: 'Demo flow' });
    expect(diff.addedNodes).toEqual(flow.nodes);
    expect(diff.addedEdges).toEqual(flow.edges);
    expect(diff.removedNodes).toEqual([]);
    expect(diff.changedNodes).toEqual([]);
  });

  it('separates added, removed and changed nodes by id', () => {
    const before = flowAt({
      nodes: [
        { id: 'kept', capability: 'demo.echo' },
        { id: 'edited', params: { retries: 1 } },
        { id: 'dropped', capability: 'demo.gone' },
      ],
    });
    const after = flowAt({
      nodes: [
        { id: 'kept', capability: 'demo.echo' },
        { id: 'edited', params: { retries: 3 } },
        { id: 'added', capability: 'demo.new' },
      ],
    });
    const diff = diffFlows(before, after);
    expect(diff.addedNodes.map((node) => node.id)).toEqual(['added']);
    expect(diff.removedNodes.map((node) => node.id)).toEqual(['dropped']);
    expect(diff.changedNodes).toEqual([
      {
        id: 'edited',
        before: { id: 'edited', params: { retries: 1 } },
        after: { id: 'edited', params: { retries: 3 } },
      },
    ]);
  });

  it('keys an edge by its whole span, so an output change is a removal plus an addition', () => {
    const before = flowAt({
      edges: [
        { from: { node: 'a', output: 'first' }, to: { node: 'b', input: 'in' } },
        { from: { node: 'b' }, to: { node: 'c', input: 'in' } },
      ],
    });
    const after = flowAt({
      edges: [
        { from: { node: 'a', output: 'second' }, to: { node: 'b', input: 'in' } },
        { from: { node: 'b' }, to: { node: 'c', input: 'in' } },
      ],
    });
    const diff = diffFlows(before, after);
    expect(diff.addedEdges).toEqual([
      { from: { node: 'a', output: 'second' }, to: { node: 'b', input: 'in' } },
    ]);
    expect(diff.removedEdges).toEqual([
      { from: { node: 'a', output: 'first' }, to: { node: 'b', input: 'in' } },
    ]);
  });

  it('detects a renamed flow and a changed trigger', () => {
    const before = flowAt();
    const after = flowAt({ name: 'Renamed', trigger: { kind: 'event', type: 'sensor.*' } });
    const diff = diffFlows(before, after);
    expect(diff.isNameChanged).toBe(true);
    expect(diff.name).toEqual({ before: 'Demo flow', after: 'Renamed' });
    expect(diff.isTriggerChanged).toBe(true);
    expect(diff.trigger.after).toEqual({ kind: 'event', type: 'sensor.*' });
  });

  it('detects a description that is added, changed or removed', () => {
    const described = flowAt({ description: 'Daily digest' });
    expect(diffFlows(flowAt(), described).description).toEqual({
      before: undefined,
      after: 'Daily digest',
    });
    expect(diffFlows(described, flowAt({ description: 'Weekly' })).isDescriptionChanged).toBe(true);
    expect(diffFlows(described, flowAt()).isDescriptionChanged).toBe(true);
    expect(diffFlows(described, flowAt({ description: 'Daily digest' })).isDescriptionChanged).toBe(
      false,
    );
  });

  it("counts a new flow's description as a change only when it has one", () => {
    expect(diffFlows(undefined, flowAt()).isDescriptionChanged).toBe(false);
    expect(diffFlows(undefined, flowAt({ description: 'Daily' })).isDescriptionChanged).toBe(true);
  });
});
