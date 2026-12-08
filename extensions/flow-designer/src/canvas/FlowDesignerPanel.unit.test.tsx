import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FLOW_LIST_FIXTURES } from './canvasFixtures';
import type { DesignNodeData } from './designNode';
import { EditorInspector, FlowDetailsInspector } from './FlowDesignerPanel';

const [flow] = FLOW_LIST_FIXTURES;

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

describe('FlowDetailsInspector', () => {
  const markup = renderToStaticMarkup(<FlowDetailsInspector flow={flow} onEdit={() => {}} />);
  const head = markup.slice(0, markup.indexOf('dl-flow-details-title'));

  it('heads the details with the status, the trigger and Edit', () => {
    expect(head).toContain('>active<');
    expect(head).toContain('cron · at 07:00');
    expect(head).toContain('>Edit<');
  });

  it('puts the name and the description below the head', () => {
    const body = markup.slice(markup.indexOf('dl-flow-details-title'));
    expect(body).toContain('value="Morning digest"');
    expect(body).toContain('Fetches the morning reading');
  });
});
