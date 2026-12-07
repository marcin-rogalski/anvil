import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqliteDatabase } from '../SqliteDatabase';
import { SqliteAppPreferenceStore } from './SqliteAppPreferenceStore';

describe('SqliteAppPreferenceStore', () => {
  let directory: string;
  let db: SqliteDatabase;
  let store: SqliteAppPreferenceStore;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-app-preferences-'));
    db = new SqliteDatabase(join(directory, 'app-preferences.db'));
    store = new SqliteAppPreferenceStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('answers an empty object while nothing is saved', async () => {
    expect(await store.get()).toEqual({});
  });

  it('round-trips each kind of value, null included', async () => {
    await store.save({
      theme: 'light',
      openOnSurfaceId: null,
      showApprovalPrompt: false,
      listenerPort: 8080,
    });
    expect(await store.get()).toEqual({
      theme: 'light',
      openOnSurfaceId: null,
      showApprovalPrompt: false,
      listenerPort: 8080,
    });
  });

  it('a second save updates only its own fields', async () => {
    await store.save({ theme: 'high-contrast', approvalExpiryMinutes: null });
    expect(await store.get()).toEqual({
      theme: 'high-contrast',
      openOnSurfaceId: null,
      showApprovalPrompt: false,
      listenerPort: 8080,
      approvalExpiryMinutes: null,
    });
  });
});
