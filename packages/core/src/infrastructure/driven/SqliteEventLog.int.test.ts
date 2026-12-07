import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NewFact } from '../../application/ports/adapters/EventLogPort';
import { SqliteDatabase } from '../SqliteDatabase';
import { SqliteEventLog } from './SqliteEventLog';

const newFact = (type: string, overrides: Partial<NewFact> = {}): NewFact => ({
  time: '2026-12-06T00:00:00.000Z',
  type,
  source: 'system',
  traceId: 'trace-1',
  payload: { ok: true },
  ...overrides,
});

describe('SqliteEventLog', () => {
  let directory: string;
  let db: SqliteDatabase;
  let log: SqliteEventLog;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-log-'));
    db = new SqliteDatabase(join(directory, 'facts.db'));
    log = new SqliteEventLog(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('round-trips a fact through append and query', async () => {
    const appended = await log.append(newFact('system.ping', { payload: { note: 'hello' } }));
    const [read] = await log.query({ types: ['system.ping'] });
    expect(read).toEqual(appended);
    expect(read?.payload).toEqual({ note: 'hello' });
  });

  it('assigns monotonic gapless seq under interleaved appends from two connections', async () => {
    const second = new SqliteDatabase(join(directory, 'facts.db'));
    const other = new SqliteEventLog(second);
    const fromFirst: number[] = [];
    const fromSecond: number[] = [];
    for (let index = 0; index < 25; index += 1) {
      fromFirst.push((await log.append(newFact('system.ping', { payload: { index } }))).seq);
      fromSecond.push((await other.append(newFact('system.ping', { payload: { index } }))).seq);
    }
    second.close();
    const all = [...fromFirst, ...fromSecond];
    expect(new Set(all).size).toBe(all.length);
    expect(fromFirst).toEqual([...fromFirst].sort((a, b) => a - b));
    expect(fromSecond).toEqual([...fromSecond].sort((a, b) => a - b));
    expect(Math.max(...all) - Math.min(...all) + 1).toBe(all.length);
  });

  it('pages with a keyset cursor without skipping or duplicating under inserts', async () => {
    const paged = new SqliteDatabase(join(directory, 'pages.db'));
    const pagedLog = new SqliteEventLog(paged);
    const seeded: number[] = [];
    for (let index = 0; index < 30; index += 1) {
      seeded.push((await pagedLog.append(newFact('system.ping', { payload: { index } }))).seq);
    }
    const firstPage = await pagedLog.query({ limit: 10 });
    for (let index = 0; index < 5; index += 1) {
      await pagedLog.append(newFact('system.ping', { payload: { late: index } }));
    }
    const [lastOfFirstPage] = firstPage.slice(-1);
    if (!lastOfFirstPage) throw new Error('expected a first page of ten facts');
    const secondPage = await pagedLog.query({ after: lastOfFirstPage.seq, limit: 10 });
    paged.close();
    const visited = [...firstPage, ...secondPage].map((fact) => fact.seq);
    expect(visited).toEqual([...visited].sort((a, b) => a - b));
    expect(new Set(visited).size).toBe(visited.length);
    for (const seq of seeded.slice(0, 20)) {
      expect(visited).toContain(seq);
    }
  });

  it('reads the latest rows first when the query says desc', async () => {
    const ordered = new SqliteDatabase(join(directory, 'order.db'));
    const orderedLog = new SqliteEventLog(ordered);
    for (const index of [1, 2, 3]) {
      await orderedLog.append(newFact('system.ping', { payload: { index } }));
    }

    const newest = await orderedLog.query({ types: ['system.ping'], order: 'desc', limit: 2 });
    const oldest = await orderedLog.query({ types: ['system.ping'] });
    ordered.close();

    expect(newest.map((fact) => (fact.payload as { index: number }).index)).toEqual([3, 2]);
    expect(oldest.map((fact) => (fact.payload as { index: number }).index)).toEqual([1, 2, 3]);
  });

  it('honours from and to as inclusive time bounds', async () => {
    const bounded = new SqliteDatabase(join(directory, 'bounds.db'));
    const boundedLog = new SqliteEventLog(bounded);
    await boundedLog.append(newFact('system.ping', { time: '2026-12-01T00:00:00.000Z' }));
    await boundedLog.append(newFact('system.ping', { time: '2026-12-06T00:00:00.000Z' }));
    await boundedLog.append(newFact('system.ping', { time: '2026-12-11T00:00:00.000Z' }));
    const inWindow = await boundedLog.query({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-06T00:00:00.000Z',
    });
    bounded.close();
    expect(inWindow.map((fact) => fact.time)).toEqual([
      '2026-12-01T00:00:00.000Z',
      '2026-12-06T00:00:00.000Z',
    ]);
  });

  it('combines type, source and trace filters by intersection', async () => {
    const combined = new SqliteDatabase(join(directory, 'combined.db'));
    const combinedLog = new SqliteEventLog(combined);
    await combinedLog.append(newFact('sensor.temp', { source: 'ha-bridge' }));
    await combinedLog.append(newFact('sensor.temp', { source: 'marcin' }));
    await combinedLog.append(newFact('sensor.humidity', { source: 'ha-bridge' }));
    await combinedLog.append(newFact('chat.prompt', { source: 'ha-bridge', traceId: 'trace-2' }));
    const matched = await combinedLog.query({
      types: ['sensor.*'],
      sources: ['ha-bridge'],
      traceId: 'trace-1',
    });
    combined.close();
    expect(matched.map((fact) => fact.type)).toEqual(['sensor.temp', 'sensor.humidity']);
  });

  it('uses the type and trace indexes', () => {
    const plan = db.connection
      .prepare('EXPLAIN QUERY PLAN SELECT seq FROM facts WHERE type = ?;')
      .all('system.ping') as { detail: string }[];
    expect(plan.some((row) => row.detail.includes('facts_type_idx'))).toBe(true);
    const tracePlan = db.connection
      .prepare('EXPLAIN QUERY PLAN SELECT seq FROM facts WHERE trace_id = ?;')
      .all('trace-1') as { detail: string }[];
    expect(tracePlan.some((row) => row.detail.includes('facts_trace_idx'))).toBe(true);
  });

  it('clamps an oversized page size', async () => {
    const clamped = new SqliteDatabase(join(directory, 'clamped.db'));
    const clampedLog = new SqliteEventLog(clamped);
    for (let index = 0; index < 1100; index += 1) {
      await clampedLog.append(newFact('system.ping', { payload: { index } }));
    }
    const page = await clampedLog.query({ limit: 5000 });
    clamped.close();
    expect(page).toHaveLength(1000);
  });
});
