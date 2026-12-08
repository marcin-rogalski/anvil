import { useState } from 'react';
import { Button, Dialog, Input, Textarea } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';
import { messageOf } from './errorMessage';
import { setFlowDetails } from './flowEditing';

type FlowSummary = IpcResponse<'flows.list'>['flows'][number];

/** A flow's name and description, edited apart from the canvas; the save lands on the head. */
export function FlowDetailsModal({
  summary,
  onClose,
}: {
  summary: FlowSummary;
  onClose: () => void;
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
      const head = await getIpcClient().invoke('flows.getRevision', {
        revisionId: summary.headRevisionId,
      });
      const document = head.status === 'ok' ? head.revision?.content : undefined;
      if (document === undefined) {
        setError('the head revision could not be read');
        return;
      }
      const trimmedDescription = description.trim();
      const saved = await getIpcClient().invoke('flows.save', {
        flow: setFlowDetails(document, {
          name: name.trim(),
          description: trimmedDescription === '' ? undefined : trimmedDescription,
        }),
      });
      if (saved.status === 'rejected') {
        setError(saved.reason ?? 'the save was rejected');
        return;
      }
      setError(undefined);
      onClose();
    } catch (caught: unknown) {
      setError(messageOf(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title="Flow details">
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
        <Button variant="secondary" onClick={onClose}>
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
    </Dialog>
  );
}
