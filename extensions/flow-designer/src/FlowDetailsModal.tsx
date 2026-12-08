import { useState } from 'react';
import { Button, Dialog, Input, Textarea } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';
import { messageOf } from './errorMessage';
import { setFlowDetails } from './flowEditing';
import type { FlowDetailsChange } from './flowEditing';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];

/** A flow's name and description, edited apart from the canvas; the save lands on the head. */
export function FlowDetailsModal({
  summary,
  onClose,
}: {
  summary: FlowSummary;
  onClose: () => void;
}) {
  const saveDetails = async (details: FlowDetailsChange): Promise<void> => {
    const head = await getIpcClient().invoke('flows.getRevision', {
      revisionId: summary.headRevisionId,
    });
    const document = head.status === 'ok' ? head.revision?.content : undefined;
    if (document === undefined) throw new Error('the head revision could not be read');
    const saved = await getIpcClient().invoke('flows.save', {
      flow: setFlowDetails(document, details),
    });
    if (saved.status === 'rejected') throw new Error(saved.reason ?? 'the save was rejected');
    onClose();
  };

  return (
    <Dialog open onClose={onClose} title="Flow details">
      <FlowDetailsForm summary={summary} onSave={saveDetails} onCancel={onClose} />
    </Dialog>
  );
}

/** The details' fields and actions; a save that throws shows its message under the fields. */
export function FlowDetailsForm({
  summary,
  onSave,
  onCancel,
}: {
  summary: Pick<FlowSummary, 'name' | 'description' | 'status'>;
  onSave: (details: FlowDetailsChange) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(summary.name);
  const [description, setDescription] = useState(summary.description ?? '');
  const [error, setError] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const isEditable = summary.status !== 'proposed';

  const save = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    try {
      const trimmedDescription = description.trim();
      await onSave({
        name: name.trim(),
        description: trimmedDescription === '' ? undefined : trimmedDescription,
      });
      setError(undefined);
    } catch (caught: unknown) {
      setError(messageOf(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="dl-details-modal">
        <Input
          ariaLabel="Name"
          value={name}
          readOnly={!isEditable}
          onChange={setName}
          description={
            isEditable ? undefined : 'A proposed flow is read until a human activates it.'
          }
        />
        <Textarea
          label="Description"
          value={description}
          disabled={!isEditable}
          placeholder={isEditable ? 'What this flow is for' : undefined}
          onChange={setDescription}
        />
        {error === undefined ? null : (
          <p className="designer-action-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="dl-details-modal-actions">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={saving}
          disabled={!isEditable || name.trim() === ''}
          onClick={() => void save()}
        >
          Save
        </Button>
      </div>
    </>
  );
}
