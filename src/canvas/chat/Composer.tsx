import { useState } from 'react';
import { Icon, IconButton } from '@anvil/ui';
import type { AttachmentKind } from './chatFixtures';
import { MODEL_LABEL, METER_VISIBLE_PERCENT, QUEUED_PROMPTS } from './chatFixtures';

const noop = (): void => {};

const CHIP_ICONS = { flow: 'flow', fact: 'log', file: 'blocks' } as const;

const RING_RADIUS = 6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** The prompt box: one line that grows, with attach, the model, the meter and send in its bar. */
export function Composer({
  isWorking,
  meterPercent,
  attachments,
  onOpenContext,
}: {
  isWorking: boolean;
  meterPercent: number;
  attachments: readonly { readonly kind: AttachmentKind; readonly label: string }[];
  onOpenContext: () => void;
}) {
  const [prompt, setPrompt] = useState('');
  return (
    <div className="cv-composer">
      {isWorking && QUEUED_PROMPTS.length > 0 ? (
        <ul className="cv-queue" aria-label="Queued prompts">
          {QUEUED_PROMPTS.map((queued) => (
            <li key={queued.id}>
              <span className="cv-queue-text">{queued.text}</span>
              <IconButton icon="close" label="Remove the queued prompt" onClick={noop} />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="cv-prompt-box">
        {attachments.length === 0 ? null : (
          <div className="cv-chips">
            {attachments.map((attachment) => (
              <span className="cv-chip" key={attachment.label}>
                <Icon name={CHIP_ICONS[attachment.kind]} size={12} />
                {attachment.label}
                <button
                  type="button"
                  className="cv-chip-remove"
                  aria-label={`Remove ${attachment.label}`}
                >
                  <Icon name="close" size={10} />
                </button>
              </span>
            ))}
          </div>
        )}
        <textarea
          className="cv-prompt-input"
          aria-label="Prompt"
          rows={1}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder={
            isWorking ? 'Queue a follow-up…' : 'Ask, or @ to attach a flow, a fact or a file'
          }
        />
        <div className="cv-prompt-bar">
          <IconButton icon="plus" label="Attach" onClick={noop} />
          <button type="button" className="cv-model">
            {MODEL_LABEL}
            <Icon name="chevron" size={10} />
          </button>
          <span className="cv-prompt-spacer" />
          {meterPercent < METER_VISIBLE_PERCENT ? null : (
            <button
              type="button"
              className="cv-meter"
              aria-label={`Context: ${meterPercent}% of the window used; open the layers`}
              onClick={onOpenContext}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <circle className="cv-meter-track" cx="8" cy="8" r={RING_RADIUS} />
                <circle
                  className="cv-meter-fill"
                  cx="8"
                  cy="8"
                  r={RING_RADIUS}
                  strokeDasharray={`${(RING_LENGTH * meterPercent) / 100} ${RING_LENGTH}`}
                />
              </svg>
              <span>{meterPercent}%</span>
            </button>
          )}
          {isWorking ? (
            <button type="button" className="cv-send" data-action="stop" aria-label="Stop">
              <Icon name="stop" size={12} />
            </button>
          ) : (
            <button type="button" className="cv-send" aria-label="Send">
              <Icon name="send" size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
