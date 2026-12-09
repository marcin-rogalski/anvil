import type { FactDto } from '@anvil/sdk';

type SessionStatus = 'working' | 'needs-input' | 'completed';

export interface SessionFixture {
  readonly id: string;
  readonly title: string;
  readonly status: SessionStatus;
  readonly isUnread: boolean;
  readonly day: 'Today' | 'Yesterday' | 'Earlier';
}

export const SESSION_FIXTURES: readonly SessionFixture[] = [
  {
    id: 's-1',
    title: 'Digest for Tuesday',
    status: 'working',
    isUnread: false,
    day: 'Today',
  },
  {
    id: 's-2',
    title: 'Why did the webhook drop?',
    status: 'needs-input',
    isUnread: false,
    day: 'Today',
  },
  {
    id: 's-3',
    title: 'Rename the inbox flow',
    status: 'completed',
    isUnread: true,
    day: 'Today',
  },
  {
    id: 's-4',
    title: 'Summarise yesterday sensors',
    status: 'completed',
    isUnread: false,
    day: 'Yesterday',
  },
  {
    id: 's-5',
    title: 'Draft a cron for the backup',
    status: 'completed',
    isUnread: false,
    day: 'Yesterday',
  },
  {
    id: 's-6',
    title: 'What does context.build trim first?',
    status: 'completed',
    isUnread: false,
    day: 'Earlier',
  },
];

export const PINNED_SESSION_IDS: readonly string[] = ['s-6'];

export const MODEL_LABEL = 'qwen3-32b';

export type ActivityStep =
  | { readonly kind: 'thinking'; readonly seconds: number; readonly summary: string }
  | { readonly kind: 'call'; readonly capability: string; readonly meta: string };

export interface ReplyFixture {
  readonly state: 'done' | 'streaming' | 'stopped' | 'failed';
  readonly text: string;
  readonly time: string;
  readonly reason?: string | undefined;
}

export type StreamEntry =
  | {
      readonly kind: 'exchange';
      readonly id: string;
      readonly prompt: string;
      readonly time: string;
      readonly workedSeconds: number;
      readonly activity: readonly ActivityStep[];
      readonly reply: ReplyFixture;
    }
  | {
      readonly kind: 'compacted';
      readonly id: string;
      readonly replaced: number;
      readonly summary: string;
    };

export const STREAM_FIXTURES: readonly StreamEntry[] = [
  {
    kind: 'exchange',
    id: 'e-1',
    prompt: 'Run the digest for Tuesday and tell me what it found.',
    time: '10:02',
    workedSeconds: 9,
    activity: [
      {
        kind: 'thinking',
        seconds: 8,
        summary: 'Weighed reading the sensor log against running the digest flow first.',
      },
      { kind: 'call', capability: 'context.build', meta: '1,220 tokens' },
      { kind: 'call', capability: 'flows.run daily-digest', meta: '41s' },
    ],
    reply: {
      state: 'done',
      text: 'The digest found one dropped webhook and three late sensors. The flow finished in 41 seconds, and nothing needs your approval.',
      time: '10:03',
    },
  },
  {
    kind: 'compacted',
    id: 'c-1',
    replaced: 6,
    summary: 'Six earlier turns folded into a 90-token summary: the digest run and what it found.',
  },
  {
    kind: 'exchange',
    id: 'e-2',
    prompt: 'Stop — I meant the sensors only.',
    time: '10:06',
    workedSeconds: 1,
    activity: [],
    reply: { state: 'stopped', text: 'Yesterday the sensors were quiet except', time: '10:06' },
  },
  {
    kind: 'exchange',
    id: 'e-3',
    prompt: 'And if the listener was down, say so.',
    time: '10:08',
    workedSeconds: 2,
    activity: [{ kind: 'call', capability: 'context.build', meta: '2,310 tokens' }],
    reply: {
      state: 'failed',
      text: 'The listener was down since',
      time: '10:08',
      reason: 'The provider refused the turn: the context no longer fit the window.',
    },
  },
  {
    kind: 'exchange',
    id: 'e-4',
    prompt: 'Summarise yesterday in one line.',
    time: '10:09',
    workedSeconds: 3,
    activity: [
      { kind: 'thinking', seconds: 2, summary: 'One line, so the late sensors stay out.' },
      { kind: 'call', capability: 'context.build', meta: '1,240 tokens' },
    ],
    reply: {
      state: 'streaming',
      text: 'Yesterday: one dropped webhook, recovered at 06:12',
      time: '10:09',
    },
  },
];

export const CONTEXT_LAYERS: readonly { readonly name: string; readonly tokens: number }[] = [
  { name: 'Persona', tokens: 180 },
  { name: 'Summary', tokens: 90 },
  { name: 'History', tokens: 550 },
  { name: 'Attachments', tokens: 240 },
  { name: 'Prompt', tokens: 160 },
];

export const CONTEXT_WINDOW_TOKENS = 2048;

export const CONTEXT_TOKENS = CONTEXT_LAYERS.reduce((sum, layer) => sum + layer.tokens, 0);

export const CONTEXT_PERCENT = Math.round((CONTEXT_TOKENS / CONTEXT_WINDOW_TOKENS) * 100);

// The meter stays out of the composer below half the window, where it has nothing to warn of.
export const METER_VISIBLE_PERCENT = 50;

export type AttachmentKind = 'flow' | 'fact' | 'file';

export const ATTACHMENTS: readonly { readonly kind: AttachmentKind; readonly label: string }[] = [
  { kind: 'flow', label: 'daily-digest' },
  { kind: 'fact', label: 'sensor.note 06:12' },
];

export const QUEUED_PROMPTS: readonly { readonly id: string; readonly text: string }[] = [
  { id: 'q-1', text: 'Then file a note on the dropped webhook.' },
  { id: 'q-2', text: 'And tell me when the digest flow is active again.' },
];

const TRACE_START = Date.parse('2026-12-08T10:02:10.000Z');

function fact(
  seq: number,
  offsetMs: number,
  type: string,
  span: { readonly spanId?: string | undefined; readonly parentSpanId?: string | undefined },
): FactDto {
  return {
    id: `chat-fact-${seq}`,
    seq,
    time: new Date(TRACE_START + offsetMs).toISOString(),
    type,
    source: 'flow',
    traceId: 'trace-chat-1',
    payload: {},
    ...span,
  };
}

export const CHAT_TRACE_FACTS: readonly FactDto[] = [
  fact(1, 0, 'flow.run.started', { spanId: 'run' }),
  fact(2, 3, 'node.started', { spanId: 'history', parentSpanId: 'run' }),
  fact(3, 40, 'node.finished', { parentSpanId: 'history' }),
  fact(4, 44, 'node.started', { spanId: 'context', parentSpanId: 'run' }),
  fact(5, 120, 'node.finished', { parentSpanId: 'context' }),
  fact(6, 124, 'node.started', { spanId: 'chat', parentSpanId: 'run' }),
  fact(7, 1630, 'node.finished', { parentSpanId: 'chat' }),
  fact(8, 1633, 'flow.run.completed', { parentSpanId: 'run' }),
];
