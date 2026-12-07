import type { AppPreferenceStorePort } from '../../application/ports/adapters/AppPreferenceStorePort';
import type { AppPreferences } from '../../domain/AppPreferences';
import type { SqliteDatabase } from '../SqliteDatabase';

type AppPreferenceRow = {
  name: string;
  value: string;
};

export class SqliteAppPreferenceStore implements AppPreferenceStorePort {
  readonly #db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.#db = db;
  }

  async get(): Promise<Readonly<Record<string, unknown>>> {
    const rows = this.#db.connection
      .prepare('SELECT name, value FROM app_preferences;')
      .all() as AppPreferenceRow[];
    return Object.fromEntries(rows.map((row) => [row.name, JSON.parse(row.value) as unknown]));
  }

  async save(changes: Partial<AppPreferences>): Promise<void> {
    const connection = this.#db.connection;
    const upsert = connection.prepare(
      `INSERT INTO app_preferences (name, value) VALUES (?, ?)
       ON CONFLICT (name) DO UPDATE SET value = excluded.value;`,
    );
    connection.exec('BEGIN;');
    try {
      for (const [name, value] of Object.entries(changes)) {
        upsert.run(name, JSON.stringify(value));
      }
      connection.exec('COMMIT;');
    } catch (error) {
      connection.exec('ROLLBACK;');
      throw error;
    }
  }
}
