import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DesignNodeData } from './designNode';
import { MenuPort, NodeCard } from './designNode';

const FETCH: DesignNodeData = {
  kind: 'step',
  label: 'fetch',
  detail: 'web.fetch',
  inputs: ['url'],
  outputs: ['title', 'body'],
  linkedInputs: [],
  linkedOutputs: ['body'],
  isExpanded: false,
};

function renderCard(data: DesignNodeData, isExpanded: boolean): string {
  return renderToStaticMarkup(
    <NodeCard
      data={data}
      isSelected={false}
      isExpanded={isExpanded}
      onToggleFields={() => {}}
      Port={MenuPort}
    />,
  );
}

function listPorts(markup: string): string[] {
  return markup.match(/<span class="dv-port[^"]*" style="top:\d+(\.\d+)?px"><\/span>/g) ?? [];
}

describe('NodeCard', () => {
  it('folded, gathers a side with several fields into one visible pill on the head', () => {
    const ports = listPorts(renderCard(FETCH, false));
    const outs = ports.filter((port) => port.includes('is-out'));
    expect(outs).toHaveLength(2);
    for (const port of outs) expect(port).toContain('top:22px');
    expect(outs.filter((port) => !port.includes('is-stacked'))).toEqual([
      '<span class="dv-port is-out is-group" style="top:22px"></span>',
    ]);
  });

  it('folded, keeps a lone field as a plain dot, hollow while unlinked', () => {
    const ins = listPorts(renderCard(FETCH, false)).filter((port) => port.includes('is-in'));
    expect(ins).toEqual(['<span class="dv-port is-in is-unlinked" style="top:22px"></span>']);
  });

  it('folded, keeps the rows mounted but out of reach, so they can fold and unfold smoothly', () => {
    const markup = renderCard(FETCH, false);
    expect(markup).toContain('class="dv-card-fields" inert="" aria-hidden="true"');
    expect(markup).toContain('aria-expanded="false"');
  });

  it('open, gives every field its own row and a dot on that row', () => {
    const markup = renderCard(FETCH, true);
    expect(markup.match(/class="dv-card-row"/g)).toHaveLength(2);
    expect(markup).not.toContain('inert');
    const outs = listPorts(markup).filter((port) => port.includes('is-out'));
    expect(outs).toEqual([
      '<span class="dv-port is-out is-unlinked" style="top:55px"></span>',
      '<span class="dv-port is-out" style="top:77px"></span>',
    ]);
  });

  it('never folds a node with at most one field a side: no chevron, its row always shown', () => {
    const summarise = { ...FETCH, inputs: ['text'], outputs: ['summary'], linkedOutputs: [] };
    const markup = renderCard(summarise, false);
    expect(markup).not.toContain('dv-fields-toggle');
    expect(markup).not.toContain('inert');
    expect(listPorts(markup)).toEqual([
      '<span class="dv-port is-in is-unlinked" style="top:55px"></span>',
      '<span class="dv-port is-out is-unlinked" style="top:55px"></span>',
    ]);
  });

  it('marks an end with the stop glyph and draws no out dot', () => {
    const markup = renderCard({ ...FETCH, kind: 'end', outputs: [], linkedOutputs: [] }, false);
    expect(markup).toContain('data-icon="stop"');
    expect(listPorts(markup).filter((port) => port.includes('is-out'))).toEqual([]);
  });
});
