import type { FactDto } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import { formatThreadTime, listThreads } from './threadList';

let seq = 0;
const fact = (type: string, time: string, payload: unknown): FactDto => {
  seq += 1;
  return { id: `fact-${seq}`, seq, time, type, source: 'view', traceId: 'trace', payload };
};

describe('listThreads', () => {
  it('names each thread by its first prompt and orders them by latest message', () => {
    const threads = listThreads([
      fact('chat.prompt', '2026-12-05T09:00:00.000Z', { threadId: 'old', text: 'Morning digest' }),
      fact('chat.prompt', '2026-12-06T09:00:00.000Z', {
        threadId: 'new',
        text: 'Release notes\nfor v0.1.0',
      }),
      fact('reply.completed', '2026-12-07T09:00:00.000Z', { threadId: 'old', text: 'Done.' }),
      fact('chat.prompt', '2026-12-07T10:00:00.000Z', { threadId: 'new', text: 'Second ask' }),
    ]);
    expect(threads).toEqual([
      { id: 'new', title: 'Release notes', lastActiveAt: '2026-12-07T10:00:00.000Z' },
      { id: 'old', title: 'Morning digest', lastActiveAt: '2026-12-07T09:00:00.000Z' },
    ]);
  });

  it('calls a thread with no prompt untitled, and ignores facts that are not messages', () => {
    const threads = listThreads([
      fact('reply.completed', '2026-12-07T09:00:00.000Z', { threadId: 'chat', text: 'Hi' }),
      fact('sensor.note', '2026-12-07T09:30:00.000Z', { threadId: 'sensor', text: 'fired' }),
      fact('chat.prompt', '2026-12-07T09:40:00.000Z', { text: 'no thread' }),
    ]);
    expect(threads).toEqual([
      { id: 'chat', title: 'Untitled thread', lastActiveAt: '2026-12-07T09:00:00.000Z' },
    ]);
  });
});

describe('formatThreadTime', () => {
  const now = new Date(2026, 11, 7, 18, 0);

  it('shows the time for a message from today', () => {
    expect(formatThreadTime(new Date(2026, 11, 7, 7, 44).toISOString(), now)).toMatch(/44/);
  });

  it('shows the weekday for a message from the past week', () => {
    const friday = new Date(2026, 11, 4, 9, 0);
    expect(formatThreadTime(friday.toISOString(), now)).toBe(
      friday.toLocaleDateString(undefined, { weekday: 'short' }),
    );
  });

  it('shows the date, not the weekday, for a message seven calendar days back', () => {
    const lastMonday = new Date(2026, 10, 30, 19, 0);
    expect(formatThreadTime(lastMonday.toISOString(), now)).toBe(
      lastMonday.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    );
  });

  it('shows the date for anything older', () => {
    expect(formatThreadTime(new Date(2026, 10, 2, 9, 0).toISOString(), now)).toMatch(/2/);
  });
});
