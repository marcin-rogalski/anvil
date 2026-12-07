import type { ReactNode } from 'react';
import { Icon, type IconName } from '../Icon/Icon';

export type MessageSpeaker = 'user' | 'assistant';

export function Message({
  speaker,
  author,
  time,
  text,
  streaming = false,
}: {
  speaker: MessageSpeaker;
  author: string;
  time: string;
  text: string;
  streaming?: boolean | undefined;
}) {
  const paragraphs = text.split(/\n{2,}/);
  return (
    <article
      className="anvil-message"
      data-speaker={speaker}
      aria-busy={streaming ? true : undefined}
    >
      <div className="anvil-message-meta">
        <span className="anvil-message-author">{author}</span>
        <time>{time}</time>
      </div>
      <div className="anvil-message-body">
        {paragraphs.map((paragraph, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the paragraphs of one message never reorder
          <p key={index}>
            {paragraph}
            {streaming && index === paragraphs.length - 1 ? (
              <span className="anvil-message-cursor" aria-hidden="true" />
            ) : null}
          </p>
        ))}
      </div>
    </article>
  );
}

export function MessageEvent({
  icon = 'webhook',
  source,
  text,
  meta,
}: {
  icon?: IconName | undefined;
  source: string;
  text: string;
  meta?: ReactNode | undefined;
}) {
  return (
    <div className="anvil-message-event">
      <Icon name={icon} />
      <span>
        <span className="anvil-message-event-source">{source}:</span> {text}
      </span>
      {meta === undefined ? null : <span className="anvil-message-event-meta">{meta}</span>}
    </div>
  );
}
