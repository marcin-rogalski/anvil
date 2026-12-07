import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqliteDatabase } from '../SqliteDatabase';
import { SqliteExtensionEnabledStore } from './SqliteExtensionEnabledStore';

describe('SqliteExtensionEnabledStore', () => {
  let directory: string;
  let db: SqliteDatabase;
  let store: SqliteExtensionEnabledStore;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-enabled-'));
    db = new SqliteDatabase(join(directory, 'enabled.db'));
    store = new SqliteExtensionEnabledStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('answers undefined for an extension it has never been told about', async () => {
    expect(await store.get('test.ghost')).toBeUndefined();
  });

  it('round-trips off and on again', async () => {
    await store.save('test.extension', false);
    expect(await store.get('test.extension')).toBe(false);
    await store.save('test.extension', true);
    expect(await store.get('test.extension')).toBe(true);
  });
});
