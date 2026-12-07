import type { FactDto } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import { toMessages } from './threadMessages';

const fact = (type: string, payload: unknown, id: string): FactDto => ({
  id,
  seq: 1,
  time: '2026-12-07T00:00:00.000Z',
  type,
  source: 'view',
  traceId: 'trace-x',
  priority: 'normal',
  payload,
});

describe('toMessages', () => {
  it('folds the thread prompts and completed replies into messages', () => {
    const messages = toMessages(
      [
        fact('chat.prompt', { text: 'hello', threadId: 't1' }, 'f1'),
        fact('reply.completed', { text: 'hi', threadId: 't1', modelRef: 'provider.chat' }, 'f2'),
        fact('chat.prompt', { text: 'elsewhere', threadId: 't2' }, 'f3'),
        fact('context.built', { plan: {} }, 'f4'),
      ],
      't1',
    );

    expect(messages).toEqual([
      {
        id: 'f1',
        role: 'user',
        text: 'hello',
        time: '2026-12-07T00:00:00.000Z',
        modelRef: undefined,
      },
      {
        id: 'f2',
        role: 'assistant',
        text: 'hi',
        time: '2026-12-07T00:00:00.000Z',
        modelRef: 'provider.chat',
      },
    ]);
  });

  it('skips a reply that names no thread', () => {
    const messages = toMessages([fact('reply.completed', { text: 'hi' }, 'f1')], 't1');

    expect(messages).toEqual([]);
  });
});
