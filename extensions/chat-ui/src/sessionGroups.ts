import type { ChatSession } from './ChatUiPort';

const DAY_LABELS = ['Today', 'Yesterday', 'Earlier'] as const;

type DayLabel = (typeof DAY_LABELS)[number];

export interface SessionGroup {
  readonly label: 'Pinned' | DayLabel;
  readonly sessions: readonly ChatSession[];
}

function startOfLocalDay(at: Date): number {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
}

function calculateDayLabel(updatedAt: string, now: Date): DayLabel {
  const today = startOfLocalDay(now);
  const updated = Date.parse(updatedAt);
  if (updated >= today) return 'Today';
  const yesterday = startOfLocalDay(new Date(today - 1));
  return updated >= yesterday ? 'Yesterday' : 'Earlier';
}

/** Pinned sessions first, then the rest under their local day, newest first; empty groups drop. */
export function calculateSessionGroups(
  sessions: readonly ChatSession[],
  now: Date,
): SessionGroup[] {
  const newestFirst = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const unpinned = newestFirst.filter((session) => !session.isPinned);
  const groups: SessionGroup[] = [
    { label: 'Pinned', sessions: newestFirst.filter((session) => session.isPinned) },
    ...DAY_LABELS.map((label) => ({
      label,
      sessions: unpinned.filter((session) => calculateDayLabel(session.updatedAt, now) === label),
    })),
  ];
  return groups.filter((group) => group.sessions.length > 0);
}
