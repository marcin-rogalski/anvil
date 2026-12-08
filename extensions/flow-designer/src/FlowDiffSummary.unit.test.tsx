import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Flow } from '@anvil/sdk';
import { diffFlows } from '@anvil/sdk';
import { FlowDiffSummary } from './FlowDiffSummary';

const flowAt = (overrides: Partial<Flow> = {}): Flow => ({
  id: 'demo.flow',
  name: 'Demo flow',
  trigger: { kind: 'manual' },
  nodes: [],
  edges: [],
  ...overrides,
});

describe('FlowDiffSummary', () => {
  it('shows a description that changed alone', () => {
    const diff = diffFlows(flowAt({ description: 'Daily' }), flowAt({ description: 'Weekly' }));
    const html = renderToStaticMarkup(<FlowDiffSummary diff={diff} />);
    expect(html).toContain('description');
    expect(html).toContain('Daily → Weekly');
    expect(html).not.toContain('No changes');
  });

  it('shows a removed description as none', () => {
    const diff = diffFlows(flowAt({ description: 'Daily' }), flowAt());
    expect(renderToStaticMarkup(<FlowDiffSummary diff={diff} />)).toContain('Daily → (none)');
  });
});
