import type { Trigger } from '@anvil/sdk';
import type { CapabilityEntry } from '../flowEditing';
import { describeCron } from '../triggerEditing';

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

export const DIGEST_TRIGGER_DETAIL = `cron · ${describeCron(DIGEST_TRIGGER.cron) ?? DIGEST_TRIGGER.cron}`;

export const FLOW_LIST_FIXTURES = [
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
    triggerDetail: 'http · POST /inbox',
    description: 'Files every message posted to the inbox webhook as a note.',
  },
  {
    flowId: 'demo.review',
    name: 'Weekly review',
    status: 'inactive',
    triggerKind: 'cron',
    triggerDetail: 'cron · Fridays at 16:00',
    description: '',
  },
] as const;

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
