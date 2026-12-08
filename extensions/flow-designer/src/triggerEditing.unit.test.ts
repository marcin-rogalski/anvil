import { describe, expect, it } from 'vitest';
import {
  defaultTriggerFor,
  describeCron,
  describeTrigger,
  parseFilter,
  recordToRows,
  rowsToRecord,
  triggerSummary,
} from './triggerEditing';

describe('defaultTriggerFor', () => {
  it('builds one shape per kind', () => {
    expect(defaultTriggerFor('event')).toEqual({ kind: 'event', type: '' });
    expect(defaultTriggerFor('http')).toEqual({ kind: 'http', method: 'GET', path: '/' });
    expect(defaultTriggerFor('cron')).toEqual({ kind: 'cron', cron: '' });
    expect(defaultTriggerFor('once')).toEqual({ kind: 'once', once: '' });
    expect(defaultTriggerFor('manual')).toEqual({ kind: 'manual' });
  });
});

describe('triggerSummary', () => {
  it('names what the trigger does without the kind, which the bar shows as a tag', () => {
    expect(triggerSummary({ kind: 'manual' })).toBe('run it by hand');
    expect(triggerSummary({ kind: 'event', type: 'agent.done' })).toBe('agent.done');
    expect(triggerSummary({ kind: 'event', type: 'agent.done', filter: { a: 1 } })).toBe(
      'agent.done, filtered',
    );
    expect(triggerSummary({ kind: 'event', type: '' })).toBe('no type yet');
    expect(triggerSummary({ kind: 'http', method: 'POST', path: '/hooks/x' })).toBe(
      'POST /hooks/x',
    );
    expect(triggerSummary({ kind: 'cron', cron: '*/5 * * * *' })).toBe('*/5 * * * *');
    expect(triggerSummary({ kind: 'cron', cron: '' })).toBe('no expression yet');
    expect(triggerSummary({ kind: 'once', once: '2026-12-08T14:30' })).toBe('2026-12-08T14:30');
    expect(triggerSummary({ kind: 'once', once: '' })).toBe('no instant yet');
  });
});

describe('describeCron', () => {
  it('previews the shapes people actually write', () => {
    expect(describeCron('* * * * *')).toBe('every minute');
    expect(describeCron('*/5 * * * *')).toBe('every 5 minutes');
    expect(describeCron('*/1 * * * *')).toBe('every 1 minute');
    expect(describeCron('0 9 * * *')).toBe('at 09:00');
    expect(describeCron('5 9 * * *')).toBe('at 09:05');
    expect(describeCron('30 14 * * 1,5')).toBe('at 14:30 on Monday and Friday');
    expect(describeCron('*/15 * * * 1,3,5')).toBe(
      'every 15 minutes on Monday, Wednesday and Friday',
    );
    expect(describeCron('0 9 * * 7')).toBe('at 09:00 on Sunday');
    expect(describeCron('0 9 * * 0')).toBe('at 09:00 on Sunday');
  });

  it('stays silent rather than guess at anything else', () => {
    expect(describeCron('')).toBeUndefined();
    expect(describeCron('abc')).toBeUndefined();
    expect(describeCron('0 0 * * 29 2 *')).toBeUndefined();
    expect(describeCron('*/15 9-17 * * *')).toBeUndefined();
    expect(describeCron('*/0 * * * *')).toBeUndefined();
    expect(describeCron('60 9 * * *')).toBeUndefined();
    expect(describeCron('0 24 * * *')).toBeUndefined();
    expect(describeCron('0 9 * * 8')).toBeUndefined();
    expect(describeCron('0 9 * * 1-5')).toBeUndefined();
    expect(describeCron('*/5 * * *')).toBeUndefined();
  });
});

describe('recordToRows / rowsToRecord', () => {
  it('round-trips a declaration through editable rows', () => {
    const rows = recordToRows({ q: 'string', n: 'number' });
    expect(rows).toEqual([
      { name: 'q', type: 'string' },
      { name: 'n', type: 'number' },
    ]);
    expect(rowsToRecord(rows)).toEqual({ q: 'string', n: 'number' });
  });

  it('treats an absent declaration and an unnamed row as nothing', () => {
    expect(recordToRows(undefined)).toEqual([]);
    expect(rowsToRecord([])).toBeUndefined();
    expect(rowsToRecord([{ name: '', type: 'string' }])).toBeUndefined();
    expect(
      rowsToRecord([
        { name: 'q', type: 'string' },
        { name: '', type: 'number' },
      ]),
    ).toEqual({
      q: 'string',
    });
  });
});

describe('parseFilter', () => {
  it('reads an empty filter as no filter', () => {
    expect(parseFilter('')).toEqual({});
    expect(parseFilter('   ')).toEqual({});
  });

  it('accepts a JSON object of field matches', () => {
    expect(parseFilter('{"agent": "claude"}')).toEqual({ value: { agent: 'claude' } });
  });

  it('refuses anything that is not a JSON object', () => {
    expect(parseFilter('nope').error).toContain('not valid JSON');
    expect(parseFilter('[1, 2]').error).toContain('JSON object');
    expect(parseFilter('null').error).toContain('JSON object');
    expect(parseFilter('"text"').error).toContain('JSON object');
  });
});

describe('describeTrigger', () => {
  it('names the kind, then the trigger in plain words', () => {
    expect(describeTrigger({ kind: 'cron', cron: '0 16 * * 5' })).toBe('cron · at 16:00 on Friday');
    expect(describeTrigger({ kind: 'http', method: 'POST', path: '/inbox' })).toBe(
      'http · POST /inbox',
    );
    expect(describeTrigger({ kind: 'manual' })).toBe('manual · run it by hand');
  });

  it('falls back to the expression when a cron has no plain reading', () => {
    expect(describeTrigger({ kind: 'cron', cron: '' })).toBe('cron · no expression yet');
  });
});
