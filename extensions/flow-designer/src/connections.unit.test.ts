import { describe, expect, it } from 'vitest';
import type { Flow } from '@anvil/sdk';
import {
  bindingInputRoots,
  edgeForAttempt,
  edgeKey,
  findConnectionProblem,
  handlesForNode,
  WHOLE_HANDLE,
} from './connections';
import type { CapabilitySchemas } from './connections';

const echoSchemas: CapabilitySchemas = {
  input: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
  output: { type: 'object', properties: { echoed: { type: 'string' } }, required: ['echoed'] },
};
const counterSchemas: CapabilitySchemas = {
  input: { type: 'object', properties: { count: { type: 'number' } }, required: ['count'] },
  output: { type: 'object', properties: { total: { type: 'number' } } },
};
const nowSchemas: CapabilitySchemas = {
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: { type: 'string' },
};

const schemas = new Map<string, CapabilitySchemas>([
  ['system.echo', echoSchemas],
  ['system.counter', counterSchemas],
  ['system.now', nowSchemas],
]);

const flow: Flow = {
  id: 'demo.flow',
  name: 'Demo',
  trigger: { kind: 'manual' },
  nodes: [
    { id: 'source', capability: 'system.echo' },
    { id: 'sink', capability: 'system.echo' },
    { id: 'counter', capability: 'system.counter' },
    { id: 'clock', capability: 'system.now' },
    { id: 'bound', binding: '$input.modelRef' },
  ],
  edges: [],
};

describe('bindingInputRoots', () => {
  it('names the incoming field a binding walks, and nothing else', () => {
    expect(bindingInputRoots('$input.modelRef')).toEqual(['modelRef']);
    expect(bindingInputRoots('$input.a.b')).toEqual(['a']);
    expect(bindingInputRoots('$fact.payload.model')).toEqual([]);
    expect(bindingInputRoots('$input.')).toEqual([]);
    expect(bindingInputRoots('$input')).toEqual([]);
  });
});

describe('handlesForNode', () => {
  const nodeById = (id: string) => flow.nodes.find((node) => node.id === id);

  it('offers one handle per input field and per output field, plus the whole output', () => {
    expect(handlesForNode(nodeById('source'), echoSchemas)).toEqual({
      inputs: ['text'],
      outputs: ['echoed', WHOLE_HANDLE],
    });
  });

  it('offers the whole handle for a scalar output and no handle for an empty input', () => {
    expect(handlesForNode(nodeById('clock'), nowSchemas)).toEqual({
      inputs: [],
      outputs: [WHOLE_HANDLE],
    });
  });

  it("derives a binding node's handles from the paths it walks", () => {
    expect(handlesForNode(nodeById('bound'), undefined)).toEqual({
      inputs: ['modelRef'],
      outputs: [WHOLE_HANDLE],
    });
  });

  it('returns nothing for a node with no schemas to speak of', () => {
    expect(handlesForNode(undefined, undefined)).toEqual({ inputs: [], outputs: [] });
    expect(handlesForNode({ id: 'x', capability: 'unknown.thing' }, undefined)).toEqual({
      inputs: [],
      outputs: [WHOLE_HANDLE],
    });
  });
});

describe('findConnectionProblem', () => {
  const attempt = (
    source: string,
    sourceHandle: string | null,
    target: string,
    targetHandle: string | null,
  ) => ({ source, sourceHandle, target, targetHandle });

  it('accepts a named output feeding a declared input of a matching type', () => {
    expect(
      findConnectionProblem(flow, schemas, attempt('source', 'echoed', 'sink', 'text')),
    ).toBeUndefined();
  });

  it("refuses the whole object output into a string input, with the engine's own words", () => {
    const problem = findConnectionProblem(
      flow,
      schemas,
      attempt('source', WHOLE_HANDLE, 'sink', 'text'),
    );
    expect(problem).toContain('delivers object');
    expect(problem).toContain('is string');
  });

  it('refuses a type clash between a named output and the input', () => {
    const problem = findConnectionProblem(
      flow,
      schemas,
      attempt('source', 'echoed', 'counter', 'count'),
    );
    expect(problem).toContain('delivers string');
    expect(problem).toContain('is number');
  });

  it('lets a binding carry anything on both sides — it resolves at run time', () => {
    expect(
      findConnectionProblem(flow, schemas, attempt('bound', WHOLE_HANDLE, 'sink', 'text')),
    ).toBeUndefined();
    expect(
      findConnectionProblem(flow, schemas, attempt('source', 'echoed', 'bound', 'modelRef')),
    ).toBeUndefined();
  });

  it('refuses a connection into a node that offers no such input', () => {
    expect(
      findConnectionProblem(flow, schemas, attempt('source', 'echoed', 'clock', 'anything')),
    ).toContain('declares no input');
    expect(
      findConnectionProblem(flow, schemas, attempt('source', 'echoed', 'sink', null)),
    ).toContain('offers no input field');
  });

  it('refuses a connection that points at a node outside the canvas', () => {
    expect(
      findConnectionProblem(flow, schemas, attempt('ghost', 'echoed', 'sink', 'text')),
    ).toContain('not on the canvas');
  });
});

describe('edgeForAttempt', () => {
  it('maps the handles onto the edge fields, the whole handle meaning no named output', () => {
    expect(
      edgeForAttempt({ source: 'a', sourceHandle: 'echoed', target: 'b', targetHandle: 'text' }),
    ).toEqual({ from: { node: 'a', output: 'echoed' }, to: { node: 'b', input: 'text' } });
    expect(
      edgeForAttempt({
        source: 'a',
        sourceHandle: WHOLE_HANDLE,
        target: 'b',
        targetHandle: 'text',
      }),
    ).toEqual({ from: { node: 'a', output: undefined }, to: { node: 'b', input: 'text' } });
    expect(
      edgeForAttempt({ source: 'a', sourceHandle: null, target: 'b', targetHandle: 'text' }),
    ).toEqual({ from: { node: 'a', output: undefined }, to: { node: 'b', input: 'text' } });
  });

  it('refuses to build an edge without a target field', () => {
    expect(
      edgeForAttempt({ source: 'a', sourceHandle: 'echoed', target: 'b', targetHandle: null }),
    ).toBeUndefined();
  });
});

describe('edgeKey', () => {
  it('names an edge by its endpoints, output and input', () => {
    expect(
      edgeKey({ from: { node: 'a', output: 'echoed' }, to: { node: 'b', input: 'text' } }),
    ).toBe('a__echoed__b.text');
    expect(edgeKey({ from: { node: 'a' }, to: { node: 'b', input: 'text' } })).toBe('a____b.text');
  });
});
