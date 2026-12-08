import type { FactDto } from '@anvil/sdk';

export interface SessionFixture {
  readonly id: string;
  readonly title: string;
  readonly status: 'working' | 'needs-input' | 'completed';
  readonly isUnread: boolean;
  readonly updated: string;
}

export const SESSION_FIXTURES: readonly SessionFixture[] = [
  { id: 's-1', title: 'Digest for Tuesday', status: 'working', isUnread: false, updated: 'now' },
  {
    id: 's-2',
    title: 'Why did the webhook drop?',
    status: 'needs-input',
    isUnread: false,
    updated: '9m',
  },
  { id: 's-3', title: 'Rename the inbox flow', status: 'completed', isUnread: true, updated: '1h' },
  {
    id: 's-4',
    title: 'Summarise yesterday sensors',
    status: 'completed',
    isUnread: false,
    updated: 'yesterday',
  },
];

export const MODELS: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'qwen3-32b', label: 'qwen3-32b (local)' },
  { id: 'llama-scout', label: 'llama-scout (local)' },
];

export type TurnFixture =
  | { readonly kind: 'prompt'; readonly text: string; readonly time: string }
  | { readonly kind: 'thinking'; readonly seconds: number; readonly summary: string }
  | {
      readonly kind: 'call';
      readonly capability: string;
      readonly meta: string;
      readonly detail: string;
    }
  | {
      readonly kind: 'reply';
      readonly text: string;
      readonly time: string;
      readonly isStreaming?: boolean | undefined;
    }
  | { readonly kind: 'compacted'; readonly replaced: number; readonly summary: string }
  | { readonly kind: 'stopped'; readonly partial: string }
  | { readonly kind: 'failed'; readonly partial: string; readonly reason: string };

export const TURN_FIXTURES: readonly TurnFixture[] = [
  {
    kind: 'prompt',
    text: 'Run the digest for Tuesday and tell me what it found.',
    time: '10:02',
  },
  {
    kind: 'thinking',
    seconds: 8,
    summary: 'Weighed fetching the sensor log against running the digest flow first.',
  },
  {
    kind: 'call',
    capability: 'context.build',
    meta: '1,220 tokens',
    detail:
      'Layers: persona, session history, attachments, prompt. Fit to qwen3-32b at 60% of its window.',
  },
  {
    kind: 'call',
    capability: 'demo.echo',
    meta: '412ms',
    detail: 'Input { text: "…" } answered with the same text, echoed by the demo capability.',
  },
  {
    kind: 'reply',
    text: 'The digest found one dropped webhook and three late sensors. The flow finished in 41 seconds.',
    time: '10:03',
  },
  { kind: 'prompt', text: 'Now summarise yesterday in one line.', time: '10:05' },
  {
    kind: 'compacted',
    replaced: 6,
    summary:
      'Six earlier turns folded: the digest run and its findings kept as a 90-token summary.',
  },
  {
    kind: 'reply',
    text: 'Yesterday: one dropped webhook, recovered at 06:12.',
    time: '10:05',
    isStreaming: true,
  },
  { kind: 'prompt', text: 'Stop that — I meant the sensors only.', time: '10:06' },
  { kind: 'stopped', partial: 'Yesterday the sensors were quiet except…' },
  { kind: 'prompt', text: 'And if the listener was down, say so.', time: '10:08' },
  {
    kind: 'failed',
    partial: 'The listener was down since…',
    reason: 'the turn failed: the provider refused it, the context no longer fit the window',
  },
];

export const CONTEXT_LAYERS: readonly { readonly name: string; readonly tokens: number }[] = [
  { name: 'persona', tokens: 180 },
  { name: 'session history', tokens: 640 },
  { name: 'attachments', tokens: 240 },
  { name: 'prompt', tokens: 160 },
];

export const CONTEXT_WINDOW_TOKENS = 2048;

export const CONTEXT_PERCENT = Math.round(
  (CONTEXT_LAYERS.reduce((sum, layer) => sum + layer.tokens, 0) / CONTEXT_WINDOW_TOKENS) * 100,
);

// The meter stays quiet below half the window; a prompt that nearly fills it would
// otherwise push the composer down on every turn.
export const METER_VISIBLE_PERCENT = 50;

export const ATTACHMENTS: readonly {
  readonly kind: 'flow' | 'fact' | 'file';
  readonly label: string;
}[] = [
  { kind: 'flow', label: 'flow daily-digest' },
  { kind: 'fact', label: 'fact sensor.note 06:12' },
  { kind: 'file', label: 'file notes/tuesday.md' },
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
