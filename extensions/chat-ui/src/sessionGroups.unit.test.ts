import { describe, expect, it } from 'vitest';
import type { ChatSession } from './ChatUiPort';
import { calculateSessionGroups } from './sessionGroups';

const now = new Date(2026, 11, 9, 10, 0);

function session(id: string, updatedAt: Date, isPinned = false): ChatSession {
  return {
    id,
    title: id,
    status: 'idle',
    isUnread: false,
    isPinned,
    updatedAt: updatedAt.toISOString(),
  };
}

describe('calculateSessionGroups', () => {
  it('puts pinned sessions first and the rest under their local day', () => {
    const groups = calculateSessionGroups(
      [
        session('earlier', new Date(2026, 11, 1, 9, 0)),
        session('pinned', new Date(2026, 11, 2, 9, 0), true),
        session('yesterday', new Date(2026, 11, 8, 23, 59)),
        session('today', new Date(2026, 11, 9, 0, 1)),
      ],
      now,
    );
    expect(groups.map((group) => [group.label, group.sessions.map((s) => s.id)])).toEqual([
      ['Pinned', ['pinned']],
      ['Today', ['today']],
      ['Yesterday', ['yesterday']],
      ['Earlier', ['earlier']],
    ]);
  });

  it('orders each group newest first and drops empty groups', () => {
    const groups = calculateSessionGroups(
      [
        session('older', new Date(2026, 11, 9, 8, 0)),
        session('newer', new Date(2026, 11, 9, 9, 0)),
      ],
      now,
    );
    expect(groups).toEqual([
      { label: 'Today', sessions: [expect.objectContaining({ id: 'newer' }), expect.anything()] },
    ]);
  });
});
