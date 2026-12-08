import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DesignNodeData } from './designNode';
import { EditorInspector } from './FlowDesignerPanel';

const node = (kind: DesignNodeData['kind'], label: string): DesignNodeData => ({
  kind,
  label,
  detail: kind === 'start' ? 'cron · at 07:00' : `text.${label}`,
  inputs: kind === 'start' ? [] : ['text'],
  outputs: kind === 'end' ? [] : ['summary'],
  linkedInputs: [],
  linkedOutputs: [],
  isExpanded: false,
});

const renderInspector = (selectedNode: DesignNodeData | undefined) =>
  renderToStaticMarkup(<EditorInspector selectedNode={selectedNode} />);

describe('EditorInspector', () => {
  it('shows no flow details while nothing is selected', () => {
    const markup = renderInspector(undefined);
    expect(markup).toContain('Nothing selected');
    expect(markup).not.toContain('Morning digest');
  });

  it('opens the trigger editor, set to the flow trigger, for the start', () => {
    const markup = renderInspector(node('start', 'Start'));
    expect(markup).toContain('>Trigger<');
    expect(markup).toContain('designer-trigger-editor');
    expect(markup).toMatch(/<option value="cron" selected="">/);
  });

  it('shows a step its own fields', () => {
    const markup = renderInspector(node('step', 'summarise'));
    expect(markup).toContain('>summarise<');
    expect(markup).toContain('>Inputs<');
    expect(markup).not.toContain('designer-trigger-editor');
  });
});
