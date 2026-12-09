import { describe, expect, it } from 'vitest';
import type { Flow } from '@anvil/sdk';
import { WHOLE_HANDLE } from './connections';
import { filterFlows, toCanvasGraph, TRIGGER_NODE_ID } from './canvasLayout';

const flowWith = (nodes: Flow['nodes'], edges: Flow['edges']): Flow => ({
  id: 'demo.flow',
  name: 'Demo',
  trigger: { kind: 'manual' },
  nodes,
  edges,
});

describe('filterFlows', () => {
  const flows = [
    { flowId: 'demo.flow', name: 'Demo flow', status: 'active', triggerKind: 'manual' },
    { flowId: 'agent.flow', name: 'Agent flow', status: 'proposed', triggerKind: 'event' },
  ];

  it('matches the search against name and id, case-insensitively', () => {
    expect(filterFlows(flows, { search: 'DEMO', status: 'all' })).toEqual([flows[0]]);
    expect(filterFlows(flows, { search: 'agent', status: 'all' })).toEqual([flows[1]]);
  });

  it('filters by status and combines the two filters', () => {
    expect(filterFlows(flows, { search: '', status: 'proposed' })).toEqual([flows[1]]);
    expect(filterFlows(flows, { search: 'flow', status: 'active' })).toEqual([flows[0]]);
    expect(filterFlows(flows, { search: '   ', status: 'all' })).toEqual(flows);
  });
});

describe('toCanvasGraph', () => {
  it('lays a chain out left to right, one column per depth', () => {
    const graph = toCanvasGraph(
      flowWith(
        [
          { id: 'c', capability: 'system.echo' },
          { id: 'a', capability: 'system.now' },
          { id: 'b', capability: 'system.echo' },
        ],
        [
          { from: { node: 'a' }, to: { node: 'b', input: 'x' } },
          { from: { node: 'b', output: 'echoed' }, to: { node: 'c', input: 'text' } },
        ],
      ),
    );
    expect(graph.nodes.map((node) => [node.id, node.position.x])).toEqual([
      ['a', 0],
      ['b', 280],
      ['c', 560],
    ]);
    expect(graph.nodes.every((node) => node.position.y === 0)).toBe(true);
  });

  it('stacks same-depth nodes in a column, sorted by id', () => {
    const graph = toCanvasGraph(
      flowWith(
        [
          { id: 'late', capability: 'system.echo' },
          { id: 'early', binding: '$fact.modelRef' },
          { id: 'sink' },
        ],
        [
          { from: { node: 'early' }, to: { node: 'sink', input: 'x' } },
          { from: { node: 'late', output: 'echoed' }, to: { node: 'sink', input: 'x' } },
        ],
      ),
    );
    expect(graph.nodes.map((node) => [node.id, node.position.x, node.position.y])).toEqual([
      ['early', 0, 0],
      ['late', 0, 140],
      ['sink', 280, 0],
    ]);
  });

  it('shows the capability, the binding or a plain step as the node detail', () => {
    const graph = toCanvasGraph(
      flowWith(
        [
          { id: 'a', capability: 'system.echo' },
          { id: 'b', binding: '$fact.modelRef' },
          { id: 'c' },
        ],
        [],
      ),
    );
    const detailOf = (id: string): string =>
      graph.nodes.find((node) => node.id === id)?.data.detail ?? '';
    expect(detailOf('a')).toBe('system.echo');
    expect(detailOf('b')).toBe('$fact.modelRef');
    expect(detailOf('c')).toBe('step');
  });

  it('labels an edge with the named output, or the target input when there is none', () => {
    const graph = toCanvasGraph(
      flowWith(
        [
          { id: 'a', capability: 'system.echo' },
          { id: 'b', capability: 'system.echo' },
          { id: 'c', capability: 'system.echo' },
        ],
        [
          { from: { node: 'a', output: 'echoed' }, to: { node: 'b', input: 'text' } },
          { from: { node: 'a' }, to: { node: 'c', input: 'text' } },
        ],
      ),
    );
    expect(graph.edges.map((edge) => [edge.id, edge.label])).toEqual([
      ['a__echoed__b.text', 'echoed'],
      ['a____c.text', 'text'],
    ]);
  });

  it('carries the document handles on every stored edge', () => {
    const graph = toCanvasGraph(
      flowWith(
        [
          { id: 'a', capability: 'system.echo' },
          { id: 'b', capability: 'system.echo' },
        ],
        [
          { from: { node: 'a', output: 'echoed' }, to: { node: 'b', input: 'text' } },
          { from: { node: 'a' }, to: { node: 'b', input: 'other' } },
        ],
      ),
    );
    expect(graph.edges.map((edge) => [edge.sourceHandle, edge.targetHandle])).toEqual([
      ['echoed', 'text'],
      [WHOLE_HANDLE, 'other'],
    ]);
    expect(graph.derivedEdges.every((edge) => edge.sourceHandle === undefined)).toBe(true);
  });

  it('drops an edge whose endpoints are not in the document', () => {
    const graph = toCanvasGraph(
      flowWith(
        [{ id: 'a', capability: 'system.echo' }],
        [{ from: { node: 'ghost' }, to: { node: 'a', input: 'text' } }],
      ),
    );
    expect(graph.edges).toEqual([]);
  });

  it('draws a cycle without hanging, deterministically', () => {
    const cyclic = flowWith(
      [{ id: 'a' }, { id: 'b' }],
      [
        { from: { node: 'a' }, to: { node: 'b', input: 'x' } },
        { from: { node: 'b' }, to: { node: 'a', input: 'y' } },
      ],
    );
    const first = toCanvasGraph(cyclic);
    const second = toCanvasGraph(cyclic);
    expect(second).toEqual(first);
    expect(first.nodes.map((node) => node.id)).toEqual(['a', 'b']);
  });

  it('pins the trigger one column left of the roots, centred on them', () => {
    const graph = toCanvasGraph(
      flowWith(
        [
          { id: 'top', capability: 'system.echo' },
          { id: 'bottom', capability: 'system.echo' },
        ],
        [],
      ),
    );
    expect(graph.start).toEqual({
      id: TRIGGER_NODE_ID,
      position: { x: -280, y: 70 },
      data: { label: 'Start', detail: 'manual' },
    });
  });

  it('lays the depths out as rows when arranged top to bottom, the trigger above the roots', () => {
    const graph = toCanvasGraph(
      flowWith(
        [
          { id: 'left', capability: 'system.echo' },
          { id: 'right', capability: 'system.echo' },
          { id: 'sink' },
        ],
        [
          { from: { node: 'left' }, to: { node: 'sink', input: 'x' } },
          { from: { node: 'right' }, to: { node: 'sink', input: 'y' } },
        ],
      ),
      'down',
    );
    expect(graph.nodes.map((node) => [node.id, node.position.x, node.position.y])).toEqual([
      ['left', 0, 0],
      ['right', 280, 0],
      ['sink', 0, 220],
    ]);
    expect(graph.start?.position).toEqual({ x: 140, y: -220 });
  });

  it('links every step with no inbound edge to the trigger, and only those', () => {
    const graph = toCanvasGraph(
      flowWith(
        [
          { id: 'root', capability: 'system.echo' },
          { id: 'mid', capability: 'system.echo' },
          { id: 'leaf', capability: 'system.echo' },
        ],
        [{ from: { node: 'root', output: 'echoed' }, to: { node: 'mid', input: 'text' } }],
      ),
    );
    expect(graph.derivedEdges.map((edge) => edge.id)).toEqual([
      `derived:${TRIGGER_NODE_ID}->leaf`,
      `derived:${TRIGGER_NODE_ID}->root`,
    ]);
  });

  it('returns an empty graph for a flow without nodes', () => {
    const graph = toCanvasGraph(flowWith([], []));
    expect(graph.nodes).toEqual([]);
    expect(graph.edges).toEqual([]);
    expect(graph.start).toBeUndefined();
    expect(graph.derivedEdges).toEqual([]);
  });
});
