import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ApprovalExpiryMigration } from './ApprovalExpiryMigration';
import { SqliteDatabase } from './SqliteDatabase';
import { SqliteAppPreferenceStore } from './driven/SqliteAppPreferenceStore';

describe('ApprovalExpiryMigration', () => {
  let directory: string;
  let configPath: string;
  let db: SqliteDatabase;
  let store: SqliteAppPreferenceStore;
  let migration: ApprovalExpiryMigration;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-expiry-migration-'));
    configPath = join(directory, 'approval-config.json');
    db = new SqliteDatabase(join(directory, 'anvil.db'));
    store = new SqliteAppPreferenceStore(db);
    migration = new ApprovalExpiryMigration({ store, approvalConfigPath: configPath });
  });

  afterEach(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('copies the file value into the store once', async () => {
    writeFileSync(configPath, JSON.stringify({ approvalTtlMinutes: 15 }));
    await migration.run();
    expect(await store.get()).toEqual({ approvalExpiryMinutes: 15 });
    writeFileSync(configPath, JSON.stringify({ approvalTtlMinutes: 90 }));
    await migration.run();
    expect(await store.get()).toEqual({ approvalExpiryMinutes: 15 });
  });

  it('does not overwrite a stored value, never included', async () => {
    writeFileSync(configPath, JSON.stringify({ approvalTtlMinutes: 15 }));
    await store.save({ approvalExpiryMinutes: null });
    await migration.run();
    expect(await store.get()).toEqual({ approvalExpiryMinutes: null });
  });

  it.each([0, -5, 12.5, '30', null])('ignores the invalid file value %j', async (value) => {
    writeFileSync(configPath, JSON.stringify({ approvalTtlMinutes: value }));
    await migration.run();
    expect(await store.get()).toEqual({});
  });

  it('does nothing without a file or with an unreadable one', async () => {
    await migration.run();
    writeFileSync(configPath, '{ not json');
    await migration.run();
    expect(await store.get()).toEqual({});
  });
});
