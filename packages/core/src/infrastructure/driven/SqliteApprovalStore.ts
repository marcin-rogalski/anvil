import type {
  ApprovalRecord,
  ApprovalStorePort,
} from '../../application/ports/adapters/ApprovalStorePort';
import type { SqliteDatabase } from '../SqliteDatabase';

interface ApprovalRow {
  extension_id: string;
  content_hash: string;
  manifest_hash: string;
  approved_at: string;
}

export class SqliteApprovalStore implements ApprovalStorePort {
  readonly #db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.#db = db;
  }

  async get(extensionId: string): Promise<ApprovalRecord | undefined> {
    const row = this.#db.connection
      .prepare(
        'SELECT extension_id, content_hash, manifest_hash, approved_at FROM approvals WHERE extension_id = ?;',
      )
      .get(extensionId) as ApprovalRow | undefined;
    return row ? this.#toRecord(row) : undefined;
  }

  async save(record: ApprovalRecord): Promise<void> {
    this.#db.connection
      .prepare(
        `INSERT INTO approvals (extension_id, content_hash, manifest_hash, approved_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (extension_id) DO UPDATE SET
           content_hash = excluded.content_hash,
           manifest_hash = excluded.manifest_hash,
           approved_at = excluded.approved_at;`,
      )
      .run(record.extensionId, record.contentHash, record.manifestHash, record.approvedAt);
  }

  async revoke(extensionId: string): Promise<void> {
    this.#db.connection.prepare('DELETE FROM approvals WHERE extension_id = ?;').run(extensionId);
  }

  #toRecord(row: ApprovalRow): ApprovalRecord {
    return {
      extensionId: row.extension_id,
      contentHash: row.content_hash,
      manifestHash: row.manifest_hash,
      approvedAt: row.approved_at,
    };
  }
}
