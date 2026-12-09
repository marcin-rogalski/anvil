import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon, IconButton } from '@anvil/ui';
import type { ChatModel, ShowContextInput, ShowConversationInput } from './ChatUiPort';

type Attachment = ShowContextInput['attachments'][number];
type QueuedPrompt = ShowConversationInput['queuedPrompts'][number];

const CHIP_ICONS = { flow: 'flow', fact: 'log', file: 'blocks' } as const;

// The meter stays out of the composer below half the window, where it has nothing to warn of.
const METER_VISIBLE_PERCENT = 50;

const RING_RADIUS = 6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** The prompt box: one line that grows, with the model, the meter and send in its bar.
 * Attach and chip removal draw only when a handler is given. */
export function Composer({
  prompt,
  onPromptChange,
  isWorking,
  models,
  selectedModel,
  onSelectModel,
  meterPercent,
  attachments,
  queuedPrompts,
  onSubmitPrompt,
  onStop,
  onOpenContext,
  onRemoveQueuedPrompt,
  onAttach,
  onRemoveAttachment,
}: {
  prompt: string;
  onPromptChange: (text: string) => void;
  isWorking: boolean;
  models: readonly ChatModel[];
  selectedModel: ChatModel | undefined;
  onSelectModel: (model: ChatModel) => void;
  meterPercent: number | undefined;
  attachments: readonly Attachment[];
  queuedPrompts: readonly QueuedPrompt[];
  onSubmitPrompt: (text: string) => void;
  onStop: () => void;
  onOpenContext: () => void;
  onRemoveQueuedPrompt: (queuedPromptId: string) => void;
  onAttach?: (() => void) | undefined;
  onRemoveAttachment?: ((attachment: Attachment) => void) | undefined;
}) {
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isModelMenuOpen) return;
    const closeOnOutsidePress = (event: MouseEvent): void => {
      if (pickerRef.current?.contains(event.target as Node) !== true) setIsModelMenuOpen(false);
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') setIsModelMenuOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsidePress);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsidePress);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isModelMenuOpen]);
  const submit = (): void => {
    const text = prompt.trim();
    if (text === '') return;
    onSubmitPrompt(text);
    onPromptChange('');
  };
  const submitOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };
  return (
    <div className="cv-composer">
      {queuedPrompts.length > 0 ? (
        <ul className="cv-queue" aria-label="Queued prompts">
          {queuedPrompts.map((queued) => (
            <li key={queued.id}>
              <span className="cv-queue-text">{queued.text}</span>
              <IconButton
                icon="close"
                label="Remove the queued prompt"
                onClick={() => onRemoveQueuedPrompt(queued.id)}
              />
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
                {onRemoveAttachment === undefined ? null : (
                  <button
                    type="button"
                    className="cv-chip-remove"
                    aria-label={`Remove ${attachment.label}`}
                    onClick={() => onRemoveAttachment(attachment)}
                  >
                    <Icon name="close" size={10} />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        <textarea
          className="cv-prompt-input"
          aria-label="Prompt"
          rows={1}
          value={prompt}
          onChange={(event) => onPromptChange(event.target.value)}
          onKeyDown={submitOnEnter}
          placeholder={isWorking ? 'Queue a follow-up…' : 'Ask anything'}
        />
        <div className="cv-prompt-bar">
          {onAttach === undefined ? null : (
            <IconButton icon="plus" label="Attach" onClick={onAttach} />
          )}
          {models.length === 0 && selectedModel === undefined ? null : (
            <div className="cv-model-picker" ref={pickerRef}>
              <button
                type="button"
                className="cv-model"
                aria-haspopup="menu"
                aria-expanded={isModelMenuOpen}
                aria-label={
                  selectedModel === undefined
                    ? 'Select the model'
                    : `Model: ${selectedModel.model}. Select the model`
                }
                onClick={() => setIsModelMenuOpen(!isModelMenuOpen)}
              >
                {selectedModel?.model ?? 'Select the model'}
              </button>
              {isModelMenuOpen ? (
                <div className="cv-model-menu" role="menu" aria-label="Models">
                  {models.map((entry) => (
                    <button
                      key={entry.model}
                      type="button"
                      role="menuitemradio"
                      aria-checked={entry.model === selectedModel?.model}
                      className="cv-model-option"
                      onClick={() => {
                        onSelectModel(entry);
                        setIsModelMenuOpen(false);
                      }}
                    >
                      <span className="cv-model-option-name">{entry.model}</span>
                      <span className="cv-model-option-context">
                        {entry.contextTokens.toLocaleString('en-GB')} ctx
                      </span>
                    </button>
                  ))}
                  {models.length === 0 ? (
                    <p className="cv-model-empty">The server lists no models</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
          <span className="cv-prompt-spacer" />
          {meterPercent === undefined || meterPercent < METER_VISIBLE_PERCENT ? null : (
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
          {isWorking && prompt.trim() === '' ? (
            <button
              type="button"
              className="cv-send"
              data-action="stop"
              aria-label="Stop"
              onClick={onStop}
            >
              <Icon name="stop" size={12} />
            </button>
          ) : (
            <button type="button" className="cv-send" aria-label="Send" onClick={submit}>
              <Icon name="send" size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
