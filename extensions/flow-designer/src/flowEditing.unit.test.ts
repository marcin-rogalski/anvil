import { describe, expect, it } from 'vitest';
import { flowSchema, NAMESPACED_ID_PATTERN } from '@anvil/sdk';
import type { Flow } from '@anvil/sdk';
import {
  setFlowDetails,
  addEdge,
  addNode,
  defaultParamsFor,
  groupCapabilities,
  isBindingValid,
  missingProvides,
  newFlowDocument,
  newNodeId,
  paramsForForm,
  parseNameList,
  patchNode,
  removeEdge,
  removeNode,
  suppliedInputsFor,
  withoutSuppliedInputs,
} from './flowEditing';
import type { CapabilityEntry } from './flowEditing';

const emptyFlow: Flow = {
  id: 'demo.flow',
  name: 'Demo',
  trigger: { kind: 'manual' },
  nodes: [],
  edges: [],
};

const capability = (id: string): CapabilityEntry => ({
  id,
  description: `${id} description`,
  permissions: [],
  inputSchema: { type: 'object', properties: {} },
  outputSchema: { type: 'object', properties: {} },
});

describe('groupCapabilities', () => {
  it('groups by namespace, sorted, and files unqualified ids under other', () => {
    const groups = groupCapabilities([
      capability('system.now'),
      capability('mail.send'),
      capability('system.echo'),
      capability('loose'),
    ]);
    expect(groups.map((group) => group.namespace)).toEqual(['mail', 'other', 'system']);
    expect(groups[2]?.capabilities.map((entry) => entry.id)).toEqual(['system.echo', 'system.now']);
  });
});

describe('newNodeId', () => {
  it("takes the capability's last segment and suffixes collisions", () => {
    const flow = { ...emptyFlow, nodes: [{ id: 'echo' }, { id: 'echo-2' }] };
    expect(newNodeId(flow, 'system.echo')).toBe('echo-3');
    expect(newNodeId(emptyFlow, 'system.echo')).toBe('echo');
    expect(newNodeId(emptyFlow, 'loose')).toBe('loose');
  });
});

describe('newFlowDocument', () => {
  it('builds an empty manual-trigger draft under the designer namespace', () => {
    const document = newFlowDocument('m5x8k2z');
    expect(document.id).toBe('flow.designer-m5x8k2z');
    expect(NAMESPACED_ID_PATTERN.test(document.id)).toBe(true);
    expect(flowSchema.safeParse(document).success).toBe(true);
    expect(document.name).toBe('Untitled flow');
    expect(document.trigger).toEqual({ kind: 'manual' });
    expect(document.nodes).toEqual([]);
    expect(document.edges).toEqual([]);
  });
});

describe('defaultParamsFor', () => {
  it('defaults each property by its type and takes the first enum value', () => {
    const params = defaultParamsFor({
      type: 'object',
      properties: {
        text: { type: 'string' },
        count: { type: 'integer' },
        ratio: { type: 'number' },
        flag: { type: 'boolean' },
        items: { type: 'array' },
        nested: { type: 'object' },
        mode: { enum: ['fast', 'slow'] },
        mystery: {},
      },
    });
    expect(params).toEqual({
      text: '',
      count: 0,
      ratio: 0,
      flag: false,
      items: [],
      nested: {},
      mode: 'fast',
    });
  });

  it('returns empty params for a schema without properties', () => {
    expect(defaultParamsFor({ type: 'object' })).toEqual({});
    expect(defaultParamsFor(undefined)).toEqual({});
  });
});

describe('node document edits', () => {
  const withNode = (id: string): Flow => ({
    ...emptyFlow,
    nodes: [{ id, capability: 'system.echo', params: { text: 'hi' } }],
    edges: [],
  });

  it('adds a node without touching the rest of the document', () => {
    const next = addNode(withNode('a'), { id: 'b', capability: 'system.now' });
    expect(next.nodes.map((node) => node.id)).toEqual(['a', 'b']);
    expect(next.nodes[0]).toEqual({ id: 'a', capability: 'system.echo', params: { text: 'hi' } });
  });

  it('removes a node together with the edges touching it', () => {
    const flow = {
      ...emptyFlow,
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { from: { node: 'a' }, to: { node: 'b', input: 'x' } },
        { from: { node: 'b' }, to: { node: 'c', input: 'y' } },
      ],
    };
    const next = removeNode(flow, 'b');
    expect(next.nodes.map((node) => node.id)).toEqual(['a', 'c']);
    expect(next.edges).toEqual([]);
  });

  it('patches one node and leaves the others whole', () => {
    const next = patchNode(withNode('a'), 'a', {
      binding: '$input.modelRef',
      capability: undefined,
    });
    expect(next.nodes[0]).toEqual({
      id: 'a',
      binding: '$input.modelRef',
      params: { text: 'hi' },
    });
  });
});

describe('edge document edits', () => {
  const wired: Flow = {
    ...emptyFlow,
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ from: { node: 'a', output: 'echoed' }, to: { node: 'b', input: 'text' } }],
  };

  it('adds an edge without touching the nodes', () => {
    const next = addEdge(wired, { from: { node: 'a' }, to: { node: 'b', input: 'count' } });
    expect(next.edges).toHaveLength(2);
    expect(next.nodes).toEqual(wired.nodes);
  });

  it('removes an edge by its key, identical duplicates and all', () => {
    const duplicated = addEdge(wired, {
      from: { node: 'a', output: 'echoed' },
      to: { node: 'b', input: 'text' },
    });
    const next = removeEdge(duplicated, {
      from: { node: 'a', output: 'echoed' },
      to: { node: 'b', input: 'text' },
    });
    expect(next.edges).toEqual([]);
  });
});

describe('edge-supplied inputs', () => {
  const wired = {
    ...emptyFlow,
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [
      { from: { node: 'a', output: 'echoed' }, to: { node: 'b', input: 'text' } },
      { from: { node: 'a' }, to: { node: 'b', input: 'count' } },
    ],
  };

  it('names the inputs edges already deliver', () => {
    expect(suppliedInputsFor(wired, 'b')).toEqual(['text', 'count']);
    expect(suppliedInputsFor(wired, 'a')).toEqual([]);
  });

  it('keeps supplied keys out of the form values', () => {
    expect(paramsForForm({ text: 'from-form', count: 3, extra: true }, ['text'])).toEqual({
      count: 3,
      extra: true,
    });
  });

  it('strips supplied fields from the schema and its required list', () => {
    const schema = {
      type: 'object',
      properties: { text: { type: 'string' }, count: { type: 'integer' } },
      required: ['text', 'count'],
    };
    expect(withoutSuppliedInputs(schema, ['text'])).toEqual({
      type: 'object',
      properties: { count: { type: 'integer' } },
      required: ['count'],
    });
  });
});

describe('binding and blackboard helpers', () => {
  it('accepts the two resolution sources the engine walks', () => {
    expect(isBindingValid('$input.modelRef')).toBe(true);
    expect(isBindingValid('$fact.payload.model')).toBe(true);
    expect(isBindingValid('input.modelRef')).toBe(false);
    expect(isBindingValid('$input model')).toBe(false);
    expect(isBindingValid('')).toBe(false);
  });

  it('names the consumed keys no node provides', () => {
    const flow = {
      ...emptyFlow,
      nodes: [
        { id: 'a', provides: ['modelRef'] },
        { id: 'b', consumes: ['modelRef', 'missing'] },
      ],
    };
    expect(missingProvides(flow, 'b')).toEqual(['missing']);
    expect(missingProvides(flow, 'a')).toEqual([]);
  });

  it('parses comma-separated names and drops empties', () => {
    expect(parseNameList('modelRef, tone ')).toEqual(['modelRef', 'tone']);
    expect(parseNameList('  ')).toBeUndefined();
  });
});

describe('setFlowDetails', () => {
  const flow: Flow = {
    id: 'demo.flow',
    name: 'Demo',
    description: 'Old',
    trigger: { kind: 'manual' },
    nodes: [],
    edges: [],
  };

  it('sets the name and a trimmed description', () => {
    const next = setFlowDetails(flow, { name: 'Digest', description: '  Daily digest ' });
    expect(next).toMatchObject({ name: 'Digest', description: 'Daily digest' });
  });

  it('leaves the description out when it is blank, so the document still parses', () => {
    const next = setFlowDetails(flow, { name: 'Demo', description: '  ' });
    expect('description' in next).toBe(false);
    expect(flowSchema.safeParse(next).success).toBe(true);
  });
});
