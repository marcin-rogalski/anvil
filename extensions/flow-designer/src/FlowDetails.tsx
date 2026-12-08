import { useState } from 'react';
import { Button, Input, Textarea } from '@anvil/ui';
import type { FlowListItem } from './canvasLayout';
import type { FlowDetailsChange } from './flowEditing';
import { FlowStatus } from './FlowList';

/** A flow's own details beside the list; remount it per head revision to drop a stale draft. */
export function FlowDetails({
  flow,
  triggerText,
  isEditable,
  saveError,
  onEdit,
  onSaveDetails,
}: {
  flow: FlowListItem;
  triggerText: string | undefined;
  isEditable: boolean;
  saveError: string | undefined;
  onEdit: () => void;
  onSaveDetails: (change: FlowDetailsChange) => void;
}) {
  const [name, setName] = useState(flow.name);
  const [description, setDescription] = useState(flow.description ?? '');

  const commit = (): void => {
    const trimmedName = name.trim();
    if (trimmedName === '') {
      setName(flow.name);
      return;
    }
    const trimmedDescription = description.trim();
    const isUnchanged =
      trimmedName === flow.name && trimmedDescription === (flow.description ?? '');
    if (isUnchanged) return;
    onSaveDetails({
      name: trimmedName,
      description: trimmedDescription === '' ? undefined : trimmedDescription,
    });
  };

  return (
    <div className="dl-inspector">
      <div className="dl-flow-details-head">
        <FlowStatus status={flow.status} />
        <span className="designer-mono">{triggerText ?? flow.triggerKind}</span>
        <Button variant="primary" size="sm" ariaLabel={`Edit ${flow.name}`} onClick={onEdit}>
          Edit
        </Button>
      </div>
      <div className="dl-flow-details-title">
        <Input
          ariaLabel="Name"
          value={name}
          readOnly={!isEditable}
          onChange={setName}
          onCommit={commit}
        />
        <span className="designer-mono">{flow.flowId}</span>
      </div>
      <Textarea
        label="Description"
        value={description}
        placeholder={isEditable ? 'What this flow is for' : undefined}
        disabled={!isEditable}
        onChange={setDescription}
        onCommit={commit}
      />
      {saveError === undefined ? null : (
        <p className="designer-action-error" role="alert">
          {saveError}
        </p>
      )}
    </div>
  );
}
