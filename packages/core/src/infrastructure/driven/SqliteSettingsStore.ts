import type { SettingsStorePort } from '../../application/ports/adapters/SettingsStorePort';
import type { SqliteDatabase } from '../SqliteDatabase';

interface SettingsRow {
  extension_id: string;
  content: string;
}

export class SqliteSettingsStore implements SettingsStorePort {
  readonly #db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.#db = db;
  }

  async get(extensionId: string): Promise<Record<string, unknown> | undefined> {
    const row = this.#db.connection
      .prepare('SELECT extension_id, content FROM settings WHERE extension_id = ?;')
      .get(extensionId) as SettingsRow | undefined;
    return row ? (JSON.parse(row.content) as Record<string, unknown>) : undefined;
  }

  async save(extensionId: string, values: Record<string, unknown>): Promise<void> {
    this.#db.connection
      .prepare(
        `INSERT INTO settings (extension_id, content) VALUES (?, ?)
         ON CONFLICT (extension_id) DO UPDATE SET content = excluded.content;`,
      )
      .run(extensionId, JSON.stringify(values));
  }
}
