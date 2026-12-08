import type { Edge } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import {
  createLinkId,
  listGrabbedEdgeIds,
  pickFieldFor,
  pointEdgesAt,
  removeDisplacedLinks,
} from './linkDrag';

const EDGES: Edge[] = [
  { id: 'a', source: 'fetch', sourceHandle: 'title', target: 'note', targetHandle: 'title' },
  { id: 'b', source: 'fetch', sourceHandle: 'body', target: 'summarise', targetHandle: 'text' },
  { id: 'c', source: 'summarise', sourceHandle: 'summary', target: 'note', targetHandle: 'body' },
];

describe('listGrabbedEdgeIds', () => {
  it('takes the one link of an open dot', () => {
    const ids = listGrabbedEdgeIds(EDGES, { nodeId: 'fetch', type: 'source', fieldIds: ['body'] });
    expect([...ids]).toEqual(['b']);
  });

  it('takes every link a folded dot stands for', () => {
    const ids = listGrabbedEdgeIds(EDGES, {
      nodeId: 'note',
      type: 'target',
      fieldIds: ['title', 'body'],
    });
    expect([...ids]).toEqual(['a', 'c']);
  });

  it('ignores links on the other side of the node', () => {
    const ids = listGrabbedEdgeIds(EDGES, {
      nodeId: 'summarise',
      type: 'target',
      fieldIds: ['summary'],
    });
    expect(ids.size).toBe(0);
  });
});

describe('pointEdgesAt', () => {
  it('moves only the grabbed end of the grabbed links', () => {
    const moved = pointEdgesAt(EDGES, new Set(['b']), 'source', {
      nodeId: 'search',
      handleId: 'notes',
    });
    expect(moved[1]).toEqual({ ...EDGES[1], source: 'search', sourceHandle: 'notes' });
    expect(moved[0]).toBe(EDGES[0]);
    expect(moved[2]).toBe(EDGES[2]);
  });
});

describe('pickFieldFor', () => {
  it('lands a link on the first free field of a folded dot', () => {
    const end = { nodeId: 'note', type: 'target' as const, fieldIds: ['title', 'body'] };
    expect(pickFieldFor(EDGES.slice(0, 2), end)).toBe('body');
  });

  it('falls back to the first field when every field is taken', () => {
    const end = { nodeId: 'note', type: 'target' as const, fieldIds: ['title', 'body'] };
    expect(pickFieldFor(EDGES, end)).toBe('title');
  });
});

describe('removeDisplacedLinks', () => {
  it('lets a new link into a used input replace the link already there', () => {
    const landed: Edge = {
      id: 'd',
      source: 'search',
      sourceHandle: 'notes',
      target: 'note',
      targetHandle: 'body',
    };
    const kept = removeDisplacedLinks([...EDGES, landed], new Set(['d']));
    expect(kept.map((edge) => edge.id)).toEqual(['a', 'b', 'd']);
  });

  it('keeps one of several moved links that land on the same input', () => {
    const moved = EDGES.map((edge) => ({ ...edge, target: 'store', targetHandle: 'text' }));
    const kept = removeDisplacedLinks(moved, new Set(['a', 'c']));
    expect(kept.map((edge) => edge.id)).toEqual(['a']);
  });
});

describe('createLinkId', () => {
  it('names a link by both of its ends', () => {
    expect(
      createLinkId({ source: 'fetch', sourceHandle: 'body', target: 'note', targetHandle: 'body' }),
    ).toBe('fetch.body->note.body');
  });
});
