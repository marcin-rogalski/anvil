import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqliteDatabase } from '../SqliteDatabase';
import { SqliteSettingsStore } from './SqliteSettingsStore';

describe('SqliteSettingsStore', () => {
  let directory: string;
  let db: SqliteDatabase;
  let store: SqliteSettingsStore;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-settings-'));
    db = new SqliteDatabase(join(directory, 'settings.db'));
    store = new SqliteSettingsStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('round-trips nested values', async () => {
    const values = { baseUrl: 'http://localhost:8080', models: ['a', 'b'], retries: 3 };
    await store.save('test.settings', values);
    expect(await store.get('test.settings')).toEqual(values);
  });

  it('saving again replaces the values', async () => {
    await store.save('test.replaced', { kept: 1, stale: true });
    await store.save('test.replaced', { kept: 2 });
    expect(await store.get('test.replaced')).toEqual({ kept: 2 });
  });

  it('returns undefined for an unknown extension', async () => {
    expect(await store.get('test.ghost')).toBeUndefined();
  });
});
