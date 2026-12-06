import type {
  ProjectionCheckpoint,
  ProjectionCheckpointStorePort,
} from '../../application/ports/adapters/ProjectionCheckpointStorePort';
import type { SqliteDatabase } from '../SqliteDatabase';

interface CheckpointRow {
  name: string;
  last_seq: number;
  state: string;
}

export class SqliteProjectionCheckpointStore implements ProjectionCheckpointStorePort {
  readonly #db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.#db = db;
  }

  async find(name: string): Promise<ProjectionCheckpoint | undefined> {
    const row = this.#db.connection
      .prepare('SELECT name, last_seq, state FROM projection_checkpoints WHERE name = ?;')
      .get(name) as CheckpointRow | undefined;
    if (!row) return undefined;
    return { name: row.name, lastSeq: row.last_seq, state: JSON.parse(row.state) as unknown };
  }

  async save(checkpoint: ProjectionCheckpoint): Promise<void> {
    this.#db.connection
      .prepare(
        `INSERT INTO projection_checkpoints (name, last_seq, state) VALUES (?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET last_seq = excluded.last_seq, state = excluded.state;`,
      )
      .run(checkpoint.name, checkpoint.lastSeq, JSON.stringify(checkpoint.state));
  }
}
