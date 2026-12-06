import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Flow } from '@anvil/sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqliteDatabase } from '../SqliteDatabase';
import { SqliteFlowStore } from './SqliteFlowStore';

const testFlow = (overrides: Partial<Flow> = {}): Flow => ({
  id: 'test.flow',
  name: 'Test flow',
  trigger: { kind: 'manual' },
  nodes: [{ id: 'echo', capability: 'system.echo' }],
  edges: [],
  ...overrides,
});

describe('SqliteFlowStore', () => {
  let directory: string;
  let db: SqliteDatabase;
  let store: SqliteFlowStore;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-flows-'));
    db = new SqliteDatabase(join(directory, 'flows.db'));
    store = new SqliteFlowStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('round-trips a revision through append and get', async () => {
    const flow = testFlow({ id: 'test.roundtrip', name: 'Round trip' });
    const appended = await store.appendRevision({ flow, status: 'active', author: 'human' });
    const read = await store.getRevision(appended.revisionId);
    expect(read).toEqual(appended);
    expect(read?.content).toEqual(flow);
    expect(appended.revisionId).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives identical content the same revision id whatever the key order', async () => {
    const first = await store.appendRevision({
      flow: testFlow({ id: 'test.canonical' }),
      status: 'active',
      author: 'human',
    });
    const reordered: Flow = {
      trigger: { kind: 'manual' },
      nodes: [{ id: 'echo', capability: 'system.echo' }],
      edges: [],
      id: 'test.canonical',
      name: 'Test flow',
    };
    const second = await store.appendRevision({
      flow: reordered,
      status: 'active',
      author: 'human',
    });
    expect(second.revisionId).toBe(first.revisionId);
    expect(await store.listRevisions('test.canonical')).toHaveLength(1);
  });

  it('keeps the first write of a revision: status and author are never updated', async () => {
    const flow = testFlow({ id: 'test.immutable', name: 'Immutable' });
    const first = await store.appendRevision({ flow, status: 'proposed', author: 'agent' });
    const second = await store.appendRevision({ flow, status: 'active', author: 'human' });
    expect(second.revisionId).toBe(first.revisionId);
    expect(second.status).toBe('proposed');
    expect(second.author).toBe('agent');
  });

  it('resolves a flow to its head and moves the head on set', async () => {
    const first = await store.appendRevision({
      flow: testFlow({ id: 'test.head' }),
      status: 'active',
      author: 'human',
    });
    await store.setHead({ flowId: 'test.head', revisionId: first.revisionId, status: 'active' });
    const second = await store.appendRevision({
      flow: testFlow({ id: 'test.head', name: 'Second shape' }),
      status: 'proposed',
      author: 'agent',
    });
    await store.setHead({
      flowId: 'test.head',
      revisionId: second.revisionId,
      status: 'proposed',
    });
    const head = await store.findHead('test.head');
    expect(head).toEqual({
      flowId: 'test.head',
      revisionId: second.revisionId,
      status: 'proposed',
    });
  });

  it('lists heads filtered by status and returns undefined for unknown ids', async () => {
    const proposed = await store.appendRevision({
      flow: testFlow({ id: 'test.proposed' }),
      status: 'proposed',
      author: 'agent',
    });
    const active = await store.appendRevision({
      flow: testFlow({ id: 'test.active' }),
      status: 'active',
      author: 'human',
    });
    await store.setHead({
      flowId: 'test.proposed',
      revisionId: proposed.revisionId,
      status: 'proposed',
    });
    await store.setHead({
      flowId: 'test.active',
      revisionId: active.revisionId,
      status: 'active',
    });
    const proposedHeads = (await store.listHeads({ status: 'proposed' })).map(
      (head) => head.flowId,
    );
    expect(proposedHeads).toContain('test.proposed');
    expect(proposedHeads).not.toContain('test.active');
    expect(await store.findHead('test.never-saved')).toBeUndefined();
    expect(await store.getRevision('f'.repeat(64))).toBeUndefined();
  });

  it('keeps history query and head resolution bounded at 1k revisions', async () => {
    let lastRevisionId = '';
    for (let index = 0; index < 1000; index += 1) {
      const revision = await store.appendRevision({
        flow: testFlow({ id: 'test.thousand', name: `Shape ${index}` }),
        status: 'active',
        author: 'human',
      });
      lastRevisionId = revision.revisionId;
    }
    await store.setHead({
      flowId: 'test.thousand',
      revisionId: lastRevisionId,
      status: 'active',
    });

    const historyStartedAt = Date.now();
    const history = await store.listRevisions('test.thousand');
    const historyMs = Date.now() - historyStartedAt;
    const headStartedAt = Date.now();
    const head = await store.findHead('test.thousand');
    const headMs = Date.now() - headStartedAt;

    expect(history).toHaveLength(1000);
    expect(head?.revisionId).toBe(lastRevisionId);
    expect(historyMs).toBeLessThan(500);
    expect(headMs).toBeLessThan(50);
  });

  it('marks a revision spent and reports it spent afterwards', async () => {
    const revision = await store.appendRevision({
      flow: testFlow({ id: 'test.spent' }),
      status: 'active',
      author: 'human',
    });
    expect(await store.isRevisionSpent(revision.revisionId)).toBe(false);
    await store.markRevisionSpent(revision.revisionId);
    expect(await store.isRevisionSpent(revision.revisionId)).toBe(true);
  });

  it('survives a revision being marked spent twice', async () => {
    const revision = await store.appendRevision({
      flow: testFlow({ id: 'test.spent-twice' }),
      status: 'active',
      author: 'human',
    });
    await store.markRevisionSpent(revision.revisionId);
    await store.markRevisionSpent(revision.revisionId);
    expect(await store.isRevisionSpent(revision.revisionId)).toBe(true);
  });

  it('reports an unknown revision as not spent', async () => {
    expect(await store.isRevisionSpent('f'.repeat(64))).toBe(false);
  });

  it('returns a flow history oldest first', async () => {
    const first = await store.appendRevision({
      flow: testFlow({ id: 'test.history', name: 'First' }),
      status: 'active',
      author: 'human',
    });
    const second = await store.appendRevision({
      flow: testFlow({ id: 'test.history', name: 'Second' }),
      status: 'active',
      author: 'human',
    });
    const history = await store.listRevisions('test.history');
    expect(history).toHaveLength(2);
    expect(history.map((revision) => revision.revisionId)).toEqual(
      expect.arrayContaining([first.revisionId, second.revisionId]),
    );
    const createdAts = history.map((revision) => revision.createdAt);
    expect(createdAts).toEqual([...createdAts].sort());
  });
});
