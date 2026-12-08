import type { Edge } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import {
  applyDrop,
  createLinkId,
  diffDrop,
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

describe('applyDrop and diffDrop', () => {
  const DRAFT: Edge = {
    id: 'link-draft',
    source: 'fetch',
    sourceHandle: 'body',
    target: 'link-cursor',
    targetHandle: 'in',
  };
  const end = { nodeId: 'fetch', type: 'source', fieldIds: ['body'] } as const;

  it('draws the draft onto a free dot and drops the draft', () => {
    const result = applyDrop([DRAFT], 'draw', end, new Set(), 'target', {
      nodeId: 'note',
      handleId: 'body',
      fieldIds: ['body'],
    });
    expect(result.map((edge) => edge.id)).toEqual(['fetch.body->note.body']);
    expect(diffDrop([DRAFT], result)).toEqual({
      added: result,
      moved: [],
      removed: [],
    });
  });

  it('displaces the link already on the input it lands on', () => {
    const taken: Edge = {
      id: 'c',
      source: 'summarise',
      sourceHandle: 'summary',
      target: 'note',
      targetHandle: 'body',
    };
    const result = applyDrop([DRAFT, taken], 'draw', end, new Set(), 'target', {
      nodeId: 'note',
      handleId: 'body',
      fieldIds: ['body'],
    });
    const drop = diffDrop([DRAFT, taken], result);
    expect(drop.added.map((edge) => edge.id)).toEqual(['fetch.body->note.body']);
    expect(drop.removed).toEqual(['c']);
  });

  it('moves the links of a linked dot to the dot they land on', () => {
    // The dragged dot's own side is the end that moves: an input dot drags its link's target.
    const inputEnd = { nodeId: 'summarise', type: 'target', fieldIds: ['text'] } as const;
    const result = applyDrop(EDGES, 'move', inputEnd, new Set(['b']), 'target', {
      nodeId: 'note',
      handleId: 'title',
      fieldIds: ['title'],
    });
    const moved = result.find((edge) => edge.id === 'b');
    expect(moved).toMatchObject({ target: 'note', targetHandle: 'title' });
    const drop = diffDrop(EDGES, result);
    expect(drop.moved.map((move) => move.fromId)).toEqual(['b']);
    expect(drop.added).toEqual([]);
    // The input takes one link: the link already on it makes way.
    expect(drop.removed).toEqual(['a']);
  });

  it('removes the links of a linked dot when the drop lands nowhere', () => {
    const result = applyDrop(EDGES, 'move', end, new Set(['a', 'b']), 'target', undefined);
    const drop = diffDrop(EDGES, result);
    expect(drop.removed).toEqual(['a', 'b']);
    expect(result.map((edge) => edge.id)).toEqual(['c']);
  });
});
