import { IconButton, Tag } from '@anvil/ui';
import type { FlowListItem } from './canvasLayout';

const STATUS_TONE = { active: 'success', proposed: 'accent', inactive: 'neutral' } as const;

function FlowStatus({ status }: { status: FlowListItem['status'] }) {
  return <Tag tone={STATUS_TONE[status]}>{status}</Tag>;
}

export function FlowList({
  flows,
  selectedFlowId,
  onSelectFlow,
  onEditDetails,
}: {
  flows: readonly FlowListItem[];
  selectedFlowId: string | undefined;
  onSelectFlow: (flowId: string) => void;
  onEditDetails: (flowId: string) => void;
}) {
  return (
    <ul className="designer-flow-list" aria-label="Flows">
      {flows.map((flow) => {
        const isSelected = flow.flowId === selectedFlowId;
        return (
          <li key={flow.flowId} className={isSelected ? 'dl-flow-row is-selected' : 'dl-flow-row'}>
            <button
              type="button"
              className="designer-flow"
              aria-current={isSelected ? 'true' : undefined}
              onClick={() => onSelectFlow(flow.flowId)}
            >
              <span className="designer-flow-name">{flow.name}</span>
              <span className="designer-flow-meta">
                <FlowStatus status={flow.status} />
                <span className="designer-mono">{flow.flowId}</span>
                <span className="designer-flow-trigger">{flow.triggerKind}</span>
              </span>
            </button>
            <IconButton
              icon="pencil"
              label={`Edit details of ${flow.name}`}
              onClick={() => onEditDetails(flow.flowId)}
            />
          </li>
        );
      })}
    </ul>
  );
}
