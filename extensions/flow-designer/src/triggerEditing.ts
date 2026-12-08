import type { HttpFieldType, Trigger } from '@anvil/sdk';

export type TriggerKind = Trigger['kind'];

export const TRIGGER_KINDS: readonly TriggerKind[] = ['event', 'http', 'cron', 'once', 'manual'];

// Switching kind replaces the trigger: each kind keeps its own fields, and carrying one
// kind's fields into another would only produce a document the save gate rejects.
export function defaultTriggerFor(kind: TriggerKind): Trigger {
  switch (kind) {
    case 'event':
      return { kind: 'event', type: '' };
    case 'http':
      return { kind: 'http', method: 'GET', path: '/' };
    case 'cron':
      return { kind: 'cron', cron: '' };
    case 'once':
      return { kind: 'once', once: '' };
    case 'manual':
      return { kind: 'manual' };
  }
}

export function triggerSummary(trigger: Trigger): string {
  switch (trigger.kind) {
    case 'event': {
      if (trigger.type.length === 0) return 'no type yet';
      return trigger.filter === undefined ? trigger.type : `${trigger.type}, filtered`;
    }
    case 'http':
      return `${trigger.method} ${trigger.path}`;
    case 'cron':
      return trigger.cron.length === 0 ? 'no expression yet' : trigger.cron;
    case 'once':
      return trigger.once.length === 0 ? 'no instant yet' : trigger.once;
    case 'manual':
      return 'run it by hand';
  }
}

export function describeTrigger(trigger: Trigger): string {
  const summary =
    trigger.kind === 'cron'
      ? (describeCron(trigger.cron) ?? triggerSummary(trigger))
      : triggerSummary(trigger);
  return `${trigger.kind} · ${summary}`;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

function parseWeekdayNames(field: string): string[] | undefined {
  const names: string[] = [];
  for (const part of field.split(',')) {
    if (!/^\d{1,2}$/.test(part)) return undefined;
    const value = Number(part);
    if (value > 7) return undefined;
    const name = WEEKDAY_NAMES[value === 7 ? 0 : value];
    if (name === undefined) return undefined;
    if (!names.includes(name)) names.push(name);
  }
  return names.length === 0 ? undefined : names;
}

function joinNames(names: readonly string[]): string {
  if (names.length === 1) return names[0] ?? '';
  const last = names[names.length - 1] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${last}`;
}

// A conservative plain-words preview of the shapes people actually write. Anything else
// gets no preview rather than a wrong one; the raw expression stays visible beside it.
export function describeCron(expression: string): string | undefined {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) return undefined;
  const [minute = '', hour = '', day = '', month = '', weekday = ''] = fields;
  if (day !== '*' || month !== '*') return undefined;
  const days = weekday === '*' ? undefined : parseWeekdayNames(weekday);
  if (weekday !== '*' && days === undefined) return undefined;
  const onDays = days === undefined ? '' : ` on ${joinNames(days)}`;
  if (minute === '*' && hour === '*') return 'every minute';
  const step = /^\*\/(\d{1,3})$/.exec(minute);
  if (step !== null) {
    if (hour !== '*') return undefined;
    const every = Number(step[1]);
    if (every < 1 || every > 59) return undefined;
    return `every ${every} minute${every === 1 ? '' : 's'}${onDays}`;
  }
  if (!/^\d{1,2}$/.test(minute) || !/^\d{1,2}$/.test(hour)) return undefined;
  const m = Number(minute);
  const h = Number(hour);
  if (m > 59 || h > 23) return undefined;
  return `at ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}${onDays}`;
}

export interface HttpFieldRow {
  readonly name: string;
  readonly type: HttpFieldType;
}

export function recordToRows(record: Record<string, HttpFieldType> | undefined): HttpFieldRow[] {
  if (record === undefined) return [];
  return Object.entries(record).map(([name, type]) => ({ name, type }));
}

// Rows with no name are dropped: the schema rejects an empty key, and an unnamed row
// is a row being typed, not a field yet.
export function rowsToRecord(
  rows: readonly HttpFieldRow[],
): Record<string, HttpFieldType> | undefined {
  const record: Record<string, HttpFieldType> = {};
  let named = 0;
  for (const row of rows) {
    if (row.name.length === 0) continue;
    record[row.name] = row.type;
    named += 1;
  }
  return named === 0 ? undefined : record;
}

export function parseFilter(text: string): { value?: Record<string, unknown>; error?: string } {
  const trimmed = text.trim();
  if (trimmed.length === 0) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { error: 'the filter is not valid JSON' };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { error: 'the filter must be a JSON object of field matches' };
  }
  return { value: parsed as Record<string, unknown> };
}
