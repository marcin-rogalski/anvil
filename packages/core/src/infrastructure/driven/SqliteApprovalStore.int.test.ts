import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApprovalRecord } from '../../application/ports/adapters/ApprovalStorePort';
import { SqliteDatabase } from '../SqliteDatabase';
import { SqliteApprovalStore } from './SqliteApprovalStore';

const record = (extensionId: string, overrides: Partial<ApprovalRecord> = {}): ApprovalRecord => ({
  extensionId,
  contentHash: 'a'.repeat(64),
  manifestHash: 'b'.repeat(64),
  approvedAt: '2026-12-06T12:00:00.000Z',
  ...overrides,
});

describe('SqliteApprovalStore', () => {
  let directory: string;
  let db: SqliteDatabase;
  let store: SqliteApprovalStore;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-approvals-'));
    db = new SqliteDatabase(join(directory, 'approvals.db'));
    store = new SqliteApprovalStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('round-trips a record', async () => {
    const saved = record('test.approved');
    await store.save(saved);
    expect(await store.get('test.approved')).toEqual(saved);
  });

  it('re-approval moves the pinned hashes', async () => {
    await store.save(record('test.reapproved'));
    const moved = record('test.reapproved', {
      contentHash: 'c'.repeat(64),
      approvedAt: '2026-12-06T13:00:00.000Z',
    });
    await store.save(moved);
    expect(await store.get('test.reapproved')).toEqual(moved);
  });

  it('revoke removes the record and a second revoke is silent', async () => {
    await store.save(record('test.revoked'));
    await store.revoke('test.revoked');
    expect(await store.get('test.revoked')).toBeUndefined();
    await store.revoke('test.revoked');
    expect(await store.get('test.revoked')).toBeUndefined();
  });

  it('returns undefined for an unknown extension', async () => {
    expect(await store.get('test.ghost')).toBeUndefined();
  });
});
