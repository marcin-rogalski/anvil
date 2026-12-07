import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApprovalRequest } from '../../domain/ApprovalRequest';
import { SqliteDatabase } from '../SqliteDatabase';
import { SqliteApprovalRequestStore } from './SqliteApprovalRequestStore';

const request = (id: string, overrides: Partial<ApprovalRequest> = {}): ApprovalRequest => ({
  id,
  subject: { kind: 'flowRevision', flowId: 'demo.flow', revisionId: 'rev-1' },
  origin: { kind: 'agent', agentId: 'test-agent' },
  requestedAt: '2026-12-06T12:00:00.000Z',
  expiresAt: '2026-12-06T13:00:00.000Z',
  status: 'pending',
  payloadSnapshot: { revisionId: 'rev-1' },
  traceId: 'trace-1',
  ...overrides,
});

describe('SqliteApprovalRequestStore', () => {
  let directory: string;
  let db: SqliteDatabase;
  let store: SqliteApprovalRequestStore;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-approval-requests-'));
    db = new SqliteDatabase(join(directory, 'approval-requests.db'));
    store = new SqliteApprovalRequestStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('round-trips a pending request with every subject and origin shape', async () => {
    const cases: readonly (readonly [ApprovalRequest['subject'], ApprovalRequest['origin']])[] = [
      [
        { kind: 'flowRevision', flowId: 'demo.flow', revisionId: 'rev-1' },
        { kind: 'agent', agentId: 'test-agent' },
      ],
      [{ kind: 'settingsChange', extensionId: 'anvil.sensors' }, { kind: 'human' }],
      [
        { kind: 'operation', operationId: 'extension.revoke' },
        { kind: 'agent', agentId: 'ci' },
      ],
    ];
    for (const [index, [subject, origin]] of cases.entries()) {
      const saved = request(`round-trip-${index}`, { subject, origin });
      await store.save(saved);
      expect(await store.find(`round-trip-${index}`)).toEqual(saved);
    }
  });

  it('find returns undefined for an unknown id', async () => {
    expect(await store.find('no-such-approval')).toBeUndefined();
  });

  it('saving over an id moves its status, carrying the decision fields', async () => {
    await store.save(request('decided-request'));
    const decided = request('decided-request', {
      status: 'approved',
      decidedAt: '2026-12-06T12:05:00.000Z',
      decidedBy: { kind: 'human' },
    });
    await store.save(decided);
    expect(await store.find('decided-request')).toEqual(decided);
  });
});

describe('SqliteApprovalRequestStore.listPending', () => {
  let directory: string;
  let db: SqliteDatabase;
  let store: SqliteApprovalRequestStore;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-approval-pending-'));
    db = new SqliteDatabase(join(directory, 'approval-pending.db'));
    store = new SqliteApprovalRequestStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('lists pending requests oldest first and hides decided ones', async () => {
    await store.save(request('older', { requestedAt: '2026-12-06T11:00:00.000Z' }));
    await store.save(request('newer', { requestedAt: '2026-12-06T12:00:00.000Z' }));
    await store.save(
      request('decided', {
        requestedAt: '2026-12-06T10:00:00.000Z',
        status: 'rejected',
        decidedAt: '2026-12-06T10:30:00.000Z',
        decidedBy: { kind: 'human' },
      }),
    );
    const pending = await store.listPending();
    expect(pending.map((entry) => entry.id)).toEqual(['older', 'newer']);
  });
});
