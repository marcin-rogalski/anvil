import { useState } from 'react';
import { Icon } from '@anvil/ui';
import type { ActivityStep, ReplyFixture, StreamEntry } from './chatFixtures';

/** The conversation: prompts and replies in full, the work between them folded to one row. */
export function TurnStream({
  entries,
  onViewTrace,
  isActivityOpen = false,
}: {
  entries: readonly StreamEntry[];
  onViewTrace: () => void;
  isActivityOpen?: boolean | undefined;
}) {
  return (
    <ol className="cv-stream-list">
      {entries.map((entry) =>
        entry.kind === 'compacted' ? (
          <li key={entry.id}>
            <CompactionDivider replaced={entry.replaced} summary={entry.summary} />
          </li>
        ) : (
          <li key={entry.id} className="cv-exchange">
            <p className="cv-prompt">{entry.prompt}</p>
            {entry.activity.length === 0 ? null : (
              <ActivityRow
                steps={entry.activity}
                workedSeconds={entry.workedSeconds}
                isWorking={entry.reply.state === 'streaming'}
                isInitiallyOpen={isActivityOpen}
              />
            )}
            <Reply reply={entry.reply} onViewTrace={onViewTrace} />
          </li>
        ),
      )}
    </ol>
  );
}

function summariseActivity(steps: readonly ActivityStep[]): string {
  const calls = steps.filter((step) => step.kind === 'call').length;
  const parts = [
    ...(steps.some((step) => step.kind === 'thinking') ? ['thought'] : []),
    ...(calls === 0 ? [] : [`${calls} ${calls === 1 ? 'call' : 'calls'}`]),
  ];
  return parts.join(', ');
}

function ActivityRow({
  steps,
  workedSeconds,
  isWorking,
  isInitiallyOpen,
}: {
  steps: readonly ActivityStep[];
  workedSeconds: number;
  isWorking: boolean;
  isInitiallyOpen: boolean;
}) {
  const [isOpen, setIsOpen] = useState(isInitiallyOpen);
  const lastStep = steps.at(-1);
  const label = isWorking
    ? `Working · ${lastStep?.kind === 'call' ? lastStep.capability : 'thinking'}`
    : `Worked ${workedSeconds}s · ${summariseActivity(steps)}`;
  return (
    <div className="cv-activity" data-working={isWorking ? 'true' : undefined}>
      <button
        type="button"
        className="cv-activity-toggle"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {isWorking ? <span className="cv-activity-pulse" aria-hidden="true" /> : null}
        <span>{label}</span>
        <Icon name="chevron" size={12} />
      </button>
      {isOpen ? (
        <ul className="cv-activity-steps">
          {steps.map((step, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: steps are a fixed, ordered record
            <li key={index}>
              {step.kind === 'thinking' ? (
                <>
                  <span className="cv-step-name">Thought {step.seconds}s</span>
                  <span className="cv-step-meta">{step.summary}</span>
                </>
              ) : (
                <>
                  <span className="cv-step-name cv-step-call">{step.capability}</span>
                  <span className="cv-step-meta">{step.meta}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Reply({ reply, onViewTrace }: { reply: ReplyFixture; onViewTrace: () => void }) {
  const isStreaming = reply.state === 'streaming';
  return (
    <div className="cv-reply" data-state={reply.state} aria-busy={isStreaming ? 'true' : undefined}>
      <p className="cv-reply-text">
        {reply.text}
        {isStreaming ? <span className="anvil-message-cursor" aria-hidden="true" /> : null}
      </p>
      {reply.state === 'done' ? (
        <p className="cv-reply-meta">
          {reply.time} ·{' '}
          <button type="button" className="cv-link" onClick={onViewTrace}>
            View trace
          </button>
        </p>
      ) : null}
      {reply.state === 'stopped' ? <p className="cv-reply-meta">Stopped by you</p> : null}
      {reply.state === 'failed' ? (
        <p className="cv-reply-meta cv-reply-failed">
          <Icon name="alert" size={12} />
          <span>{reply.reason}</span>
          <button type="button" className="cv-link">
            Retry
          </button>
        </p>
      ) : null}
    </div>
  );
}

function CompactionDivider({ replaced, summary }: { replaced: number; summary: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="cv-compacted">
      <button
        type="button"
        className="cv-compacted-toggle"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        Context compacted · {replaced} turns summarised
      </button>
      {isOpen ? <p className="cv-compacted-summary">{summary}</p> : null}
    </div>
  );
}
