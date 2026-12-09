import { IconButton, List, ListItem, Tag } from '@anvil/ui';
import type { FlowListItem } from './canvasLayout';

const STATUS_TONE = { active: 'success', proposed: 'accent', inactive: 'neutral' } as const;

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
    <List ariaLabel="Flows">
      {flows.map((flow) => (
        <ListItem
          key={flow.flowId}
          title={flow.name}
          meta={
            <>
              <Tag tone={STATUS_TONE[flow.status]}>{flow.status}</Tag>
              <span className="designer-mono">{flow.flowId}</span>
              <span>{flow.triggerKind}</span>
            </>
          }
          isSelected={flow.flowId === selectedFlowId}
          onSelect={() => onSelectFlow(flow.flowId)}
          actions={
            <IconButton
              icon="pencil"
              label={`Edit details of ${flow.name}`}
              onClick={() => onEditDetails(flow.flowId)}
            />
          }
        />
      ))}
    </List>
  );
}
