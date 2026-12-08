import { useState } from 'react';
import { Icon, IconButton, Select, Textarea } from '@anvil/ui';
import { ATTACHMENTS, MODELS, METER_VISIBLE_PERCENT, QUEUED_PROMPTS } from './chatFixtures';

const noop = (): void => {};

const CHIP_ICONS = { flow: 'flow', fact: 'log', file: 'blocks' } as const;

/** The prompt box: the model, the meter, the attachments, the queue, and send or stop. */
export function Composer({
  isWorking,
  meterPercent,
  onOpenContext,
}: {
  isWorking: boolean;
  meterPercent: number;
  onOpenContext: () => void;
}) {
  const [model, setModel] = useState(MODELS[0]?.id ?? '');
  const [prompt, setPrompt] = useState('');
  return (
    <div className="cv-composer">
      <div className="cv-composer-row">
        <Select
          label="Model"
          value={model}
          onChange={setModel}
          options={MODELS.map((entry) => ({ value: entry.id, label: entry.label }))}
        />
        {meterPercent < METER_VISIBLE_PERCENT ? null : (
          <button
            type="button"
            className="cv-meter"
            aria-label={`Context: ${meterPercent}% of the window used; open the layers`}
            onClick={onOpenContext}
          >
            <span className="cv-meter-bar" style={{ width: `${meterPercent}%` }} />
            <span className="cv-meter-text">{meterPercent}%</span>
          </button>
        )}
        <span className="cv-composer-actions">
          {isWorking ? <IconButton icon="stop" label="Stop" onClick={noop} /> : null}
          <IconButton icon="send" label="Send" onClick={noop} />
        </span>
      </div>
      <div className="cv-chips">
        {ATTACHMENTS.map((attachment) => (
          <span className="cv-chip" key={attachment.label}>
            <Icon name={CHIP_ICONS[attachment.kind]} size={12} />
            {attachment.label}
            <IconButton icon="close" label={`Remove ${attachment.label}`} onClick={noop} />
          </span>
        ))}
      </div>
      <Textarea
        label="Prompt"
        value={prompt}
        onChange={setPrompt}
        placeholder="Ask, or @ to attach a flow, a fact or a file"
      />
      {QUEUED_PROMPTS.length === 0 ? null : (
        <ul className="cv-queue" aria-label="Queued prompts">
          {QUEUED_PROMPTS.map((queued) => (
            <li key={queued.id}>
              <span className="cv-queue-text">{queued.text}</span>
              <IconButton icon="pencil" label="Edit the queued prompt" onClick={noop} />
              <IconButton icon="close" label="Remove the queued prompt" onClick={noop} />
            </li>
          ))}
        </ul>
      )}
      <p className="cv-composer-note">
        Sending while the turn runs queues the prompt; it stays editable until the turn ends.
      </p>
    </div>
  );
}
