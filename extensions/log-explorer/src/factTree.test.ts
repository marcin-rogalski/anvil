import { describe, expect, it } from 'vitest';
import { buildTraceTree } from './factTree';
import type { FactDto } from '@anvil/sdk';

const fact = (overrides: Partial<FactDto> & { id: string; seq: number }): FactDto => ({
  time: '2026-12-06T10:00:00.000Z',
  type: 'test.fact',
  source: 'test',
  traceId: 'trace-1',
  payload: null,
  ...overrides,
});

describe('buildTraceTree', () => {
  it('nests a fact under the fact owning its parent span', () => {
    const roots = buildTraceTree([
      fact({ id: 'run', seq: 1, spanId: 'span-run' }),
      fact({ id: 'node', seq: 2, spanId: 'span-node', parentSpanId: 'span-run' }),
    ]);
    expect(roots.map((node) => node.fact.id)).toEqual(['run']);
    expect(roots[0]?.children.map((node) => node.fact.id)).toEqual(['node']);
    expect(roots[0]?.children[0]?.depth).toBe(1);
  });

  it('nests by seq order even when the child arrives first in the input', () => {
    const roots = buildTraceTree([
      fact({ id: 'node', seq: 2, spanId: 'span-node', parentSpanId: 'span-run' }),
      fact({ id: 'run', seq: 1, spanId: 'span-run' }),
    ]);
    expect(roots.map((node) => node.fact.id)).toEqual(['run']);
    expect(roots[0]?.children.map((node) => node.fact.id)).toEqual(['node']);
  });

  it('makes a fact whose parent span is absent a root', () => {
    const roots = buildTraceTree([
      fact({ id: 'orphan', seq: 1, parentSpanId: 'span-ghost' }),
      fact({ id: 'other', seq: 2 }),
    ]);
    expect(roots.map((node) => node.fact.id)).toEqual(['orphan', 'other']);
  });

  it('makes a self-referencing span a root instead of recursing', () => {
    const roots = buildTraceTree([
      fact({ id: 'loop', seq: 1, spanId: 'span-me', parentSpanId: 'span-me' }),
    ]);
    expect(roots.map((node) => node.fact.id)).toEqual(['loop']);
  });

  it('measures offsets from the first fact in seq order', () => {
    const roots = buildTraceTree([
      fact({ id: 'later', seq: 2, time: '2026-12-06T10:00:00.250Z', parentSpanId: 'span-1' }),
      fact({ id: 'first', seq: 1, time: '2026-12-06T10:00:00.000Z', spanId: 'span-1' }),
    ]);
    expect(roots[0]?.offsetMs).toBe(0);
    expect(roots[0]?.children[0]?.offsetMs).toBe(250);
  });

  it('returns an empty tree for no facts', () => {
    expect(buildTraceTree([])).toEqual([]);
  });
});
