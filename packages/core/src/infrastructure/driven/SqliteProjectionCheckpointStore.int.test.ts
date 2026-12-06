import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SqliteDatabase } from '../SqliteDatabase';
import { SqliteProjectionCheckpointStore } from './SqliteProjectionCheckpointStore';

const readVersions = (db: SqliteDatabase): number[] =>
  (
    db.connection.prepare('SELECT version FROM schema_migrations ORDER BY version;').all() as {
      version: number;
    }[]
  ).map((row) => row.version);

describe('SqliteProjectionCheckpointStore', () => {
  let directory: string;
  let db: SqliteDatabase;
  let store: SqliteProjectionCheckpointStore;

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-checkpoints-'));
    db = new SqliteDatabase(join(directory, 'checkpoints.db'));
    store = new SqliteProjectionCheckpointStore(db);
  });

  afterAll(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('finds nothing for a name never saved', async () => {
    expect(await store.find('unprocessed')).toBeUndefined();
  });

  it('round-trips a checkpoint through save and find', async () => {
    await store.save({
      name: 'unprocessed',
      lastSeq: 42,
      state: { pending: [{ factId: 'a', seq: 1 }] },
    });
    expect(await store.find('unprocessed')).toEqual({
      name: 'unprocessed',
      lastSeq: 42,
      state: { pending: [{ factId: 'a', seq: 1 }] },
    });
  });

  it('overwrites the checkpoint of a name saved twice', async () => {
    await store.save({ name: 'active-model', lastSeq: 1, state: 'first' });
    await store.save({ name: 'active-model', lastSeq: 2, state: 'second' });
    expect(await store.find('active-model')).toEqual({
      name: 'active-model',
      lastSeq: 2,
      state: 'second',
    });
  });

  it('reopens the database without re-applying migrations', () => {
    const versionsBefore = readVersions(db);
    db.close();
    const reopened = new SqliteDatabase(join(directory, 'checkpoints.db'));
    // Equality across the reopen is the claim: re-applying would duplicate the rows.
    expect(readVersions(reopened)).toEqual(versionsBefore);
    expect(versionsBefore.length).toBeGreaterThan(0);
    reopened.close();
    db = new SqliteDatabase(join(directory, 'checkpoints.db'));
    store = new SqliteProjectionCheckpointStore(db);
  });
});
