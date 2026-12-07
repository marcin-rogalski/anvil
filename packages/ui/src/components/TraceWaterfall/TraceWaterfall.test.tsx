import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FactDto } from '@anvil/sdk';
import { buildTraceTree } from './factTree';
import { TraceWaterfall } from './TraceWaterfall';

const fact = (overrides: Partial<FactDto> & { id: string; seq: number }): FactDto => ({
  time: '2026-12-07T10:00:00.000Z',
  type: 'test.fact',
  source: 'test',
  traceId: 'trace-1',
  payload: {},
  ...overrides,
});

describe('TraceWaterfall', () => {
  it('draws one row per fact and nests the children under their parent span', () => {
    const parent = fact({ id: 'p', seq: 1, spanId: 'span-p' });
    const child = fact({
      id: 'c',
      seq: 2,
      parentSpanId: 'span-p',
      type: 'node.started',
      time: '2026-12-07T10:00:00.250Z',
    });
    const tree = buildTraceTree([child, parent]);
    const html = renderToStaticMarkup(<TraceWaterfall nodes={tree} onSelect={() => {}} />);
    expect(html).toContain('anvil-trace-row');
    expect(html).toContain('node.started');
    expect(html).toContain('+250ms');
    expect(html.indexOf('test.fact')).toBeLessThan(html.indexOf('node.started'));
  });

  it('marks a critical fact without changing the row shape', () => {
    const critical = fact({ id: 'k', seq: 1, priority: 'critical' });
    const html = renderToStaticMarkup(
      <TraceWaterfall nodes={buildTraceTree([critical])} onSelect={() => {}} />,
    );
    expect(html).toContain('is-critical');
  });
});
