import { z } from '@anvil/sdk';
import type { FactDto } from '@anvil/sdk';

export interface ChatThread {
  readonly id: string;
  readonly title: string;
  readonly lastActiveAt: string;
}

const messagePayload = z.object({ threadId: z.string(), text: z.string() });

export const UNTITLED_THREAD_TITLE = 'Untitled thread';

// A thread exists once a message names it; its first prompt names the thread, and its
// latest message orders it, newest first.
export function listThreads(facts: readonly FactDto[]): ChatThread[] {
  const threads = new Map<string, { title: string | undefined; lastActiveAt: string }>();
  for (const fact of facts) {
    if (fact.type !== 'chat.prompt' && fact.type !== 'reply.completed') continue;
    const parsed = messagePayload.safeParse(fact.payload);
    if (!parsed.success) continue;
    const { threadId, text } = parsed.data;
    const known = threads.get(threadId);
    const firstPrompt =
      fact.type === 'chat.prompt' ? text.split('\n')[0]?.trim() || undefined : undefined;
    threads.set(threadId, {
      title: known?.title ?? firstPrompt,
      lastActiveAt:
        known === undefined || fact.time > known.lastActiveAt ? fact.time : known.lastActiveAt,
    });
  }
  return [...threads]
    .map(([id, thread]) => ({
      id,
      title: thread.title ?? UNTITLED_THREAD_TITLE,
      lastActiveAt: thread.lastActiveAt,
    }))
    .sort((left, right) => right.lastActiveAt.localeCompare(left.lastActiveAt));
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Today shows the time, the past week the weekday, anything older the date.
export function formatThreadTime(instant: string, now: Date): string {
  const at = new Date(instant);
  if (at.toDateString() === now.toDateString()) {
    return at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  if (now.getTime() - at.getTime() < 7 * DAY_MS) {
    return at.toLocaleDateString(undefined, { weekday: 'short' });
  }
  return at.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
