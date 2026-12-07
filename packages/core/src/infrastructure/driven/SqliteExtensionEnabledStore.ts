import type { ExtensionEnabledStorePort } from '../../application/ports/adapters/ExtensionEnabledStorePort';
import type { SqliteDatabase } from '../SqliteDatabase';

type ExtensionEnabledRow = { enabled: number };

export class SqliteExtensionEnabledStore implements ExtensionEnabledStorePort {
  readonly #db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.#db = db;
  }

  async get(extensionId: string): Promise<boolean | undefined> {
    const row = this.#db.connection
      .prepare('SELECT enabled FROM extension_enabled WHERE extension_id = ?;')
      .get(extensionId) as ExtensionEnabledRow | undefined;
    return row === undefined ? undefined : row.enabled === 1;
  }

  async save(extensionId: string, enabled: boolean): Promise<void> {
    this.#db.connection
      .prepare(
        `INSERT INTO extension_enabled (extension_id, enabled) VALUES (?, ?)
         ON CONFLICT (extension_id) DO UPDATE SET enabled = excluded.enabled;`,
      )
      .run(extensionId, enabled ? 1 : 0);
  }
}
