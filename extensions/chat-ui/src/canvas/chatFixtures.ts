import type { FactDto } from '@anvil/sdk';
import type {
  ChatSession,
  ConversationEntry,
  ShowContextInput,
  ShowConversationInput,
  ShowModelsInput,
} from '../ChatUiPort';

// Local wall-clock times, so the page reads 10:03 in any time zone it is drawn in.
export const FIXTURE_NOW = new Date(2026, 11, 8, 10, 10);

function localAt(day: number, hour: number, minute: number): string {
  return new Date(2026, 11, day, hour, minute).toISOString();
}

export const SESSION_FIXTURES: readonly ChatSession[] = [
  {
    id: 's-1',
    title: 'Digest for Tuesday',
    status: 'working',
    isUnread: false,
    isPinned: false,
    updatedAt: localAt(8, 10, 9),
  },
  {
    id: 's-2',
    title: 'Why did the webhook drop?',
    status: 'needsInput',
    isUnread: false,
    isPinned: false,
    updatedAt: localAt(8, 9, 40),
  },
  {
    id: 's-3',
    title: 'Rename the inbox flow',
    status: 'idle',
    isUnread: true,
    isPinned: false,
    updatedAt: localAt(8, 8, 15),
  },
  {
    id: 's-4',
    title: 'Summarise yesterday sensors',
    status: 'idle',
    isUnread: false,
    isPinned: false,
    updatedAt: localAt(7, 18, 2),
  },
  {
    id: 's-5',
    title: 'Draft a cron for the backup',
    status: 'idle',
    isUnread: false,
    isPinned: false,
    updatedAt: localAt(7, 11, 30),
  },
  {
    id: 's-6',
    title: 'What does context.build trim first?',
    status: 'idle',
    isUnread: false,
    isPinned: true,
    updatedAt: localAt(1, 16, 45),
  },
];

export const CONVERSATION_FIXTURES: ConversationEntry[] = [
  {
    kind: 'exchange',
    id: 'e-1',
    prompt: 'Run the digest for Tuesday and tell me what it found.',
    promptedAt: localAt(8, 10, 2),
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
      finishedAt: localAt(8, 10, 3),
    },
    traceId: 'trace-chat-1',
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
    promptedAt: localAt(8, 10, 6),
    workedSeconds: 1,
    activity: [],
    reply: {
      state: 'stopped',
      text: 'Yesterday the sensors were quiet except',
      finishedAt: localAt(8, 10, 6),
    },
  },
  {
    kind: 'exchange',
    id: 'e-3',
    prompt: 'And if the listener was down, say so.',
    promptedAt: localAt(8, 10, 8),
    workedSeconds: 2,
    activity: [{ kind: 'call', capability: 'context.build', meta: '2,310 tokens' }],
    reply: {
      state: 'failed',
      text: 'The listener was down since',
      finishedAt: localAt(8, 10, 8),
      reason: 'The provider refused the turn: the context no longer fit the window.',
    },
  },
  {
    kind: 'exchange',
    id: 'e-4',
    prompt: 'Summarise yesterday in one line.',
    promptedAt: localAt(8, 10, 9),
    activity: [
      { kind: 'thinking', seconds: 2, summary: 'One line, so the late sensors stay out.' },
      { kind: 'call', capability: 'context.build', meta: '1,240 tokens' },
    ],
  },
];

export const LIVE_REPLY_FIXTURE = {
  exchangeId: 'e-4',
  text: 'Yesterday: one dropped webhook, recovered at 06:12',
  thinking: 'Weighing the dropped webhook against the log before answering.',
};

export const QUEUED_PROMPT_FIXTURES: ShowConversationInput['queuedPrompts'] = [
  { id: 'q-1', text: 'Then file a note on the dropped webhook.' },
  { id: 'q-2', text: 'And tell me when the digest flow is active again.' },
];

export const CONTEXT_FIXTURE: ShowContextInput = {
  sessionId: 's-1',
  model: 'qwen3-32b',
  windowTokens: 2048,
  layers: [
    { name: 'Persona', tokens: 180 },
    { name: 'Summary', tokens: 90 },
    { name: 'History', tokens: 550 },
    { name: 'Attachments', tokens: 240 },
    { name: 'Prompt', tokens: 160 },
  ],
  attachments: [
    { kind: 'flow', label: 'daily-digest' },
    { kind: 'fact', label: 'sensor.note 06:12' },
  ],
};

export const MODEL_FIXTURES: ShowModelsInput['models'] = [
  { model: 'qwen3-32b', contextTokens: 2048 },
  { model: 'qwen4-35b-a3b', contextTokens: 32768 },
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
