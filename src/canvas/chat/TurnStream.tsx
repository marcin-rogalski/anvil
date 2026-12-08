import { Button, ExpandableRow, Message, Tag } from '@anvil/ui';
import type { TurnFixture } from './chatFixtures';

/** One row per turn: prompts and replies as messages, everything else as a folded row. */
export function TurnStream({
  turns,
  onViewTrace,
}: {
  turns: readonly TurnFixture[];
  onViewTrace: () => void;
}) {
  return (
    <ol className="cv-stream-list">
      {turns.map((turn, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a turn's rows never reorder within a session
        <li key={index} className="cv-turn" data-kind={turn.kind}>
          <TurnRow turn={turn} onViewTrace={onViewTrace} />
        </li>
      ))}
    </ol>
  );
}

function TurnRow({ turn, onViewTrace }: { turn: TurnFixture; onViewTrace: () => void }) {
  switch (turn.kind) {
    case 'prompt':
      return <Message speaker="user" author="You" time={turn.time} text={turn.text} />;
    case 'reply':
      return (
        <div className="cv-turn-reply">
          <Message
            speaker="assistant"
            author="Anvil"
            time={turn.time}
            text={turn.text}
            streaming={turn.isStreaming}
          />
          {turn.isStreaming ? null : (
            <Button variant="ghost" size="sm" onClick={onViewTrace}>
              View trace
            </Button>
          )}
        </div>
      );
    case 'thinking':
      return (
        <ExpandableRow
          title={`Thought for ${turn.seconds}s`}
          meta={<Tag tone="neutral">thinking</Tag>}
          description={turn.summary}
        />
      );
    case 'call':
      return (
        <ExpandableRow
          title={<code className="cv-call-id">{turn.capability}</code>}
          meta={turn.meta}
          description={turn.detail}
        />
      );
    case 'compacted':
      return (
        <ExpandableRow
          title="Context compacted"
          meta={<Tag tone="attention">{turn.replaced} turns folded</Tag>}
          description={turn.summary}
        />
      );
    case 'stopped':
      return (
        <div className="cv-turn-partial">
          <Tag tone="neutral">stopped</Tag>
          <p>{turn.partial}</p>
          <p className="cv-turn-note">Stopped mid-reply; the partial text stays in the log.</p>
        </div>
      );
    case 'failed':
      return (
        <div className="cv-turn-partial" role="alert">
          <Tag tone="danger">failed</Tag>
          <p>{turn.partial}</p>
          <p className="cv-turn-note">{turn.reason}</p>
        </div>
      );
  }
}
