import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Input, Tag } from '@anvil/ui';
import type { ButtonSize } from '@anvil/ui';
import { groupCapabilities } from '../flowEditing';
import { CAPABILITY_ENTRIES, FLOW_LIST_FIXTURES } from './canvasFixtures';
import { CanvasDropContext, CanvasDropZone } from './canvasDrop';
import type { DesignNodeData } from './designNode';

export type FlowSummary = (typeof FLOW_LIST_FIXTURES)[number];

export const PALETTE_GROUPS = groupCapabilities(CAPABILITY_ENTRIES);

const STATUS_TONE = { active: 'success', proposed: 'accent', inactive: 'neutral' } as const;

export const noop = (): void => {};

export function DropZoneScope({ children }: { children: ReactNode }) {
  const [dropZone] = useState(() => new CanvasDropZone());
  return <CanvasDropContext value={dropZone}>{children}</CanvasDropContext>;
}

export function FlowSearch() {
  return (
    <div className="designer-filters">
      <Input label="Search" type="search" placeholder="Name or id" value="" onChange={noop} />
    </div>
  );
}

export function FlowStatus({ flow }: { flow: FlowSummary }) {
  return <Tag tone={STATUS_TONE[flow.status]}>{flow.status}</Tag>;
}

export function FlowList({
  selectedFlowId,
  onSelectFlow,
  onEditFlow,
}: {
  selectedFlowId: string | undefined;
  onSelectFlow: (flowId: string) => void;
  onEditFlow: (flowId: string) => void;
}) {
  return (
    <ul className="designer-flow-list" aria-label="Flows">
      {FLOW_LIST_FIXTURES.map((flow) => (
        <li
          key={flow.flowId}
          className={flow.flowId === selectedFlowId ? 'dl-flow-row is-selected' : 'dl-flow-row'}
        >
          <button
            type="button"
            className="designer-flow"
            aria-current={flow.flowId === selectedFlowId ? 'true' : undefined}
            onClick={() => onSelectFlow(flow.flowId)}
            onDoubleClick={() => onEditFlow(flow.flowId)}
          >
            <span className="designer-flow-name">{flow.name}</span>
            <span className="designer-flow-meta">
              <FlowStatus flow={flow} />
              <span className="designer-mono">{flow.flowId}</span>
              <span className="designer-flow-trigger">{flow.triggerKind}</span>
            </span>
          </button>
          <Button
            variant="secondary"
            size="sm"
            ariaLabel={`Edit ${flow.name}`}
            onClick={() => onEditFlow(flow.flowId)}
          >
            Edit
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function FlowActions({ size = 'md' }: { size?: ButtonSize | undefined }) {
  return (
    <div className="designer-trigger-actions">
      <Button variant="primary" size={size} onClick={noop}>
        Run now
      </Button>
      <Button variant="secondary" size={size} disabled onClick={noop}>
        Save
      </Button>
    </div>
  );
}

export function NodeFieldsInspector({ node }: { node: DesignNodeData }) {
  return (
    <div className="dl-inspector">
      <div className="dl-inspector-head">
        <h3 className="dl-inspector-title">{node.label}</h3>
        <span className="designer-mono">{node.detail}</span>
      </div>
      {node.inputs.length === 0 ? null : (
        <section className="dl-inspector-section">
          <h4 className="designer-section-title">Inputs</h4>
          {node.inputs.map((name) => (
            <Input
              key={name}
              label={name}
              value=""
              placeholder="A value, or a link"
              onChange={noop}
            />
          ))}
        </section>
      )}
      {node.outputs.length === 0 ? null : (
        <section className="dl-inspector-section">
          <h4 className="designer-section-title">Outputs</h4>
          <ul className="dl-inspector-outputs">
            {node.outputs.map((name) => (
              <li key={name} className="designer-mono">
                {name}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
