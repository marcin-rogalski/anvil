import { describe, expect, it } from 'vitest';
import { createNodeFromCapability, PANEL_FRAGMENT } from './fragments';

describe('createNodeFromCapability', () => {
  it('drops an unlinked step named after the capability, where the item landed', () => {
    const node = createNodeFromCapability('web.fetch', [], { x: 40, y: 80 });
    expect(node?.id).toBe('fetch');
    expect(node?.position).toEqual({ x: 40, y: 80 });
    expect(node?.data).toMatchObject({
      kind: 'step',
      detail: 'web.fetch',
      inputs: ['url'],
      outputs: ['title', 'body'],
      linkedInputs: [],
      linkedOutputs: [],
    });
  });

  it('numbers a second drop of the same capability', () => {
    const node = createNodeFromCapability('web.fetch', ['fetch'], { x: 0, y: 0 });
    expect(node?.id).toBe('fetch-2');
  });

  it('drops a capability with no outputs as an end', () => {
    expect(createNodeFromCapability('notes.append', [], { x: 0, y: 0 })?.data.kind).toBe('end');
  });

  it('drops nothing for a capability it does not know', () => {
    expect(createNodeFromCapability('mail.send', [], { x: 0, y: 0 })).toBeUndefined();
  });
});

describe('PANEL_FRAGMENT', () => {
  it('keeps the start node through Delete and lets every other node go', () => {
    const deletableByKind = new Map(
      PANEL_FRAGMENT.nodes.map((node) => [node.data.kind, node.deletable]),
    );
    expect(deletableByKind.get('start')).toBe(false);
    expect(deletableByKind.get('step')).toBe(true);
  });
});
