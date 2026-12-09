import { useState } from 'react';
import { Icon } from '@anvil/ui';
import type { ActivityStep, ConversationEntry, FinishedReply, ToolHop } from './ChatUiPort';

type Exchange = Extract<ConversationEntry, { kind: 'exchange' }>;

/** A reply still arriving: the text so far and the reasoning thought so far, for the
 * exchange it answers. */
export interface LiveReply {
  readonly exchangeId: string;
  readonly text: string;
  readonly thinking: string | undefined;
}

const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The conversation: prompts and replies in full, the work between them folded to one row. */
export function TurnStream({
  entries,
  liveReply,
  onViewTrace,
  onRetry,
  isActivityOpen = false,
}: {
  entries: readonly ConversationEntry[];
  liveReply: LiveReply | undefined;
  onViewTrace: (traceId: string) => void;
  onRetry: (exchangeId: string) => void;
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
          <ExchangeItem
            key={entry.id}
            exchange={entry}
            liveText={liveReply?.exchangeId === entry.id ? liveReply.text : undefined}
            liveThinking={liveReply?.exchangeId === entry.id ? liveReply.thinking : undefined}
            isActivityOpen={isActivityOpen}
            onViewTrace={onViewTrace}
            onRetry={() => onRetry(entry.id)}
          />
        ),
      )}
    </ol>
  );
}

function ExchangeItem({
  exchange,
  liveText,
  liveThinking,
  isActivityOpen,
  onViewTrace,
  onRetry,
}: {
  exchange: Exchange;
  liveText: string | undefined;
  liveThinking: string | undefined;
  isActivityOpen: boolean;
  onViewTrace: (traceId: string) => void;
  onRetry: () => void;
}) {
  const isWorking = exchange.reply === undefined;
  const traceId = exchange.traceId;
  // The live thought wins while the exchange works; the fold then falls back to the one
  // the finished reply recorded.
  const thinking =
    liveThinking === undefined || liveThinking === '' ? exchange.reply?.thinking : liveThinking;
  return (
    <li className="cv-exchange">
      <p className="cv-prompt">{exchange.prompt}</p>
      {exchange.activity.length === 0 && !isWorking ? null : (
        <ActivityRow
          steps={exchange.activity}
          workedSeconds={exchange.workedSeconds}
          isWorking={isWorking}
          isInitiallyOpen={isActivityOpen}
        />
      )}
      {exchange.hops !== undefined && exchange.hops.length > 0 ? (
        <ToolPath hops={exchange.hops} />
      ) : null}
      {thinking === undefined || thinking === '' ? null : (
        <ThinkingFold thinking={thinking} isLive={isWorking} />
      )}
      {exchange.reply !== undefined ? (
        <Reply
          reply={exchange.reply}
          onViewTrace={traceId === undefined ? undefined : () => onViewTrace(traceId)}
          onRetry={onRetry}
        />
      ) : null}
      {isWorking && liveText !== undefined ? (
        <div className="cv-reply" data-state="streaming" aria-busy="true">
          <p className="cv-reply-text">
            {liveText}
            <span className="anvil-message-cursor" aria-hidden="true" />
          </p>
        </div>
      ) : null}
    </li>
  );
}

// The reasoning folds to one row so a thinking turn reads as its prompt and reply; opening
// the row shows the thought, live while the exchange works and after it when recorded.
function ThinkingFold({ thinking, isLive }: { thinking: string; isLive: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="cv-thinking">
      <button
        type="button"
        className="cv-thinking-toggle"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {isLive ? <span className="cv-activity-pulse" aria-hidden="true" /> : null}
        <span>{isLive ? 'Thinking…' : 'Thought'}</span>
        <Icon name="chevron" size={12} />
      </button>
      {isOpen ? <p className="cv-thinking-text">{thinking}</p> : null}
    </div>
  );
}

// The tool path folds to one row between the turns so a long exchange reads as its prompts
// and replies; opening it shows the words the model spoke with each hop and the calls under
// them — waiting, the result text, or the refusal reason.
function ToolPath({ hops }: { hops: readonly ToolHop[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const calls = hops.flatMap((hop) => hop.calls);
  const names = [...new Set(calls.map((call) => call.name))];
  const isWorking = hops.some((hop) =>
    hop.calls.some((call) => !hop.results.some((result) => result.callId === call.id)),
  );
  const label = isWorking
    ? `Working · ${names.join(', ')}`
    : `Used ${calls.length} ${calls.length === 1 ? 'call' : 'calls'}${
        names.length === 0 ? '' : ` · ${names.join(', ')}`
      }`;
  return (
    <div className="cv-tool-fold">
      <button
        type="button"
        className="cv-tool-fold-toggle"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span>{label}</span>
        <Icon name="chevron" size={12} />
      </button>
      {isOpen ? (
        <ol className="cv-tool-path">
          {hops.map((hop, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the hop order is a fixed record
            <li key={index} className="cv-tool-hop">
              {hop.text === '' ? null : <p className="cv-hop-text">{hop.text}</p>}
              <ul className="cv-tool-calls">
                {hop.calls.map((call) => {
                  const result = hop.results.find((one) => one.callId === call.id);
                  return (
                    <li
                      key={call.id}
                      className="cv-tool-call"
                      data-state={result?.state ?? 'waiting'}
                    >
                      <span className="cv-step-name cv-step-call">{call.name}</span>
                      <span className="cv-step-meta">
                        {result === undefined
                          ? 'waiting'
                          : result.state === 'completed'
                            ? (result.text ?? '')
                            : (result.reason ?? 'The call failed.')}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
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

function labelActivity(
  steps: readonly ActivityStep[],
  workedSeconds: number | undefined,
  isWorking: boolean,
): string {
  if (isWorking) {
    const lastStep = steps.at(-1);
    return `Working · ${lastStep?.kind === 'call' ? lastStep.capability : 'thinking'}`;
  }
  const summary = summariseActivity(steps);
  return workedSeconds === undefined
    ? `Worked · ${summary}`
    : `Worked ${workedSeconds}s · ${summary}`;
}

function ActivityRow({
  steps,
  workedSeconds,
  isWorking,
  isInitiallyOpen,
}: {
  steps: readonly ActivityStep[];
  workedSeconds: number | undefined;
  isWorking: boolean;
  isInitiallyOpen: boolean;
}) {
  const [isOpen, setIsOpen] = useState(isInitiallyOpen);
  const canOpen = steps.length > 0;
  return (
    <div className="cv-activity" data-working={isWorking ? 'true' : undefined}>
      <button
        type="button"
        className="cv-activity-toggle"
        aria-expanded={canOpen ? isOpen : undefined}
        disabled={!canOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {isWorking ? <span className="cv-activity-pulse" aria-hidden="true" /> : null}
        <span>{labelActivity(steps, workedSeconds, isWorking)}</span>
        {canOpen ? <Icon name="chevron" size={12} /> : null}
      </button>
      {isOpen && canOpen ? (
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

function Reply({
  reply,
  onViewTrace,
  onRetry,
}: {
  reply: FinishedReply;
  onViewTrace: (() => void) | undefined;
  onRetry: () => void;
}) {
  // Every finished turn links to its waterfall, however the reply ended.
  const traceLink =
    onViewTrace === undefined ? null : (
      <>
        {' · '}
        <button type="button" className="cv-link" onClick={onViewTrace}>
          View trace
        </button>
      </>
    );
  return (
    <div className="cv-reply" data-state={reply.state}>
      <p className="cv-reply-text">{reply.text}</p>
      {reply.state === 'done' ? (
        <p className="cv-reply-meta">
          {clockFormat.format(Date.parse(reply.finishedAt))}
          {traceLink}
        </p>
      ) : null}
      {reply.state === 'stopped' ? (
        <p className="cv-reply-meta">Stopped by you{traceLink}</p>
      ) : null}
      {reply.state === 'failed' ? (
        <p className="cv-reply-meta cv-reply-failed">
          <Icon name="alert" size={12} />
          <span>{reply.reason ?? 'The reply failed.'}</span>
          <button type="button" className="cv-link" onClick={onRetry}>
            Retry
          </button>
          {traceLink}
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
        Context compacted · {replaced} {replaced === 1 ? 'turn' : 'turns'} summarised
      </button>
      {isOpen ? <p className="cv-compacted-summary">{summary}</p> : null}
    </div>
  );
}
