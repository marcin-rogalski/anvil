import { diffFlows } from '@anvil/sdk';
import type { FactDto, Flow, FlowDiff, Trigger } from '@anvil/sdk';
import type { CapabilityEntry } from '../flowEditing';
import type { FlowListItem } from '../canvasLayout';
import { describeTrigger } from '../triggerEditing';

interface CapabilityFixture {
  readonly id: string;
  readonly description: string;
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
}

const CAPABILITY_FIXTURES: readonly CapabilityFixture[] = [
  {
    id: 'web.fetch',
    description: 'Fetch a page and read it',
    inputs: ['url'],
    outputs: ['title', 'body'],
  },
  {
    id: 'text.summarise',
    description: 'Summarise text in a few lines',
    inputs: ['text'],
    outputs: ['summary'],
  },
  {
    id: 'text.translate',
    description: 'Translate text',
    inputs: ['text', 'language'],
    outputs: ['text'],
  },
  { id: 'notes.append', description: 'Append to a note', inputs: ['title', 'body'], outputs: [] },
  { id: 'notes.search', description: 'Search the notes', inputs: ['query'], outputs: ['notes'] },
];

export const CAPABILITY_ENTRIES: readonly CapabilityEntry[] = CAPABILITY_FIXTURES.map(
  (fixture) => ({
    id: fixture.id,
    description: fixture.description,
    permissions: [],
    inputSchema: { type: 'object', properties: toStringProperties(fixture.inputs) },
    outputSchema: { type: 'object', properties: toStringProperties(fixture.outputs) },
  }),
);

export const DIGEST_TRIGGER: Trigger = { kind: 'cron', cron: '0 7 * * *', tz: 'Europe/Warsaw' };

export const DIGEST_TRIGGER_DETAIL = describeTrigger(DIGEST_TRIGGER);

export interface FlowFixture extends FlowListItem {
  readonly triggerDetail: string;
}

export const FLOW_LIST_FIXTURES: readonly [FlowFixture, ...FlowFixture[]] = [
  {
    flowId: 'demo.digest',
    name: 'Morning digest',
    status: 'active',
    triggerKind: 'cron',
    triggerDetail: DIGEST_TRIGGER_DETAIL,
    description: 'Fetches the morning reading, summarises it and files the summary in notes.',
  },
  {
    flowId: 'demo.inbox',
    name: 'Webhook inbox',
    status: 'proposed',
    triggerKind: 'http',
    triggerDetail: describeTrigger({ kind: 'http', method: 'POST', path: '/inbox' }),
    description: 'Files every message posted to the inbox webhook as a note.',
  },
  {
    flowId: 'demo.review',
    name: 'Weekly review',
    status: 'inactive',
    triggerKind: 'cron',
    triggerDetail: describeTrigger({ kind: 'cron', cron: '0 16 * * 5' }),
  },
];

const fact = (
  seq: number,
  offsetMs: number,
  type: string,
  spans: { spanId?: string; parentSpanId?: string },
): FactDto => ({
  id: `fact-${seq}`,
  seq,
  time: new Date(Date.UTC(2026, 11, 8, 7, 0, 0, offsetMs)).toISOString(),
  type,
  source: 'engine',
  traceId: 'trace-digest',
  ...spans,
  payload: {},
});

export const RUN_TRACE_FACTS: readonly FactDto[] = [
  fact(1, 0, 'flow.run.started', { spanId: 'run' }),
  fact(2, 4, 'node.started', { spanId: 'fetch', parentSpanId: 'run' }),
  fact(3, 412, 'node.finished', { parentSpanId: 'fetch' }),
  fact(4, 415, 'node.started', { spanId: 'summarise', parentSpanId: 'run' }),
  fact(5, 1630, 'node.finished', { parentSpanId: 'summarise' }),
  fact(6, 1634, 'node.started', { spanId: 'note', parentSpanId: 'run' }),
  fact(7, 1702, 'node.finished', { parentSpanId: 'note' }),
  fact(8, 1705, 'flow.run.completed', { parentSpanId: 'run' }),
];

const ACTIVE_INBOX: Flow = {
  id: 'demo.inbox',
  name: 'Webhook inbox',
  trigger: { kind: 'http', method: 'POST', path: '/inbox' },
  nodes: [{ id: 'note', capability: 'notes.append', params: {} }],
  edges: [],
};

const PROPOSED_INBOX: Flow = {
  ...ACTIVE_INBOX,
  description: 'Files every message posted to the inbox webhook as a note.',
  nodes: [
    { id: 'summarise', capability: 'text.summarise', params: {} },
    { id: 'note', capability: 'notes.append', params: { title: 'Inbox' } },
  ],
  edges: [{ from: { node: 'summarise', output: 'summary' }, to: { node: 'note', input: 'body' } }],
};

export const PROPOSAL_DIFF: FlowDiff = diffFlows(ACTIVE_INBOX, PROPOSED_INBOX);

export const PROPOSAL_META =
  'agent "planner" proposed this revision · requested 8 Dec 2026, 07:12 · expires never';

export const MANY_FIELDS = [
  'title',
  'body',
  'url',
  'author',
  'published',
  'tags',
  'language',
  'words',
  'image',
] as const;

function toStringProperties(names: readonly string[]): Record<string, { type: 'string' }> {
  return Object.fromEntries(names.map((name) => [name, { type: 'string' as const }]));
}
