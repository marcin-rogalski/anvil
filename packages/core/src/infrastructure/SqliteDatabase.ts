import { DatabaseSync } from 'node:sqlite';

// Forward-only: a migration is applied once and never edited after.
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE facts (
     seq INTEGER PRIMARY KEY AUTOINCREMENT,
     id TEXT NOT NULL UNIQUE,
     time TEXT NOT NULL,
     type TEXT NOT NULL,
     source TEXT NOT NULL,
     trace_id TEXT NOT NULL,
     span_id TEXT,
     parent_span_id TEXT,
     priority TEXT,
     payload TEXT NOT NULL
   );
   CREATE INDEX facts_time_idx ON facts (time);
   CREATE INDEX facts_type_idx ON facts (type);
   CREATE INDEX facts_source_idx ON facts (source);
   CREATE INDEX facts_trace_idx ON facts (trace_id);`,
  `CREATE TABLE projection_checkpoints (
     name TEXT PRIMARY KEY,
     last_seq INTEGER NOT NULL,
     state TEXT NOT NULL
   );`,
  `CREATE TABLE flow_revisions (
     revision_id TEXT PRIMARY KEY,
     flow_id TEXT NOT NULL,
     content TEXT NOT NULL,
     status TEXT NOT NULL,
     author TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE INDEX flow_revisions_flow_idx ON flow_revisions (flow_id, created_at);
   CREATE TABLE flows (
     flow_id TEXT PRIMARY KEY,
     revision_id TEXT NOT NULL,
     status TEXT NOT NULL
   );`,
  `CREATE TABLE approvals (
     extension_id TEXT PRIMARY KEY,
     content_hash TEXT NOT NULL,
     manifest_hash TEXT NOT NULL,
     approved_at TEXT NOT NULL
   );
   CREATE TABLE settings (
     extension_id TEXT PRIMARY KEY,
     content TEXT NOT NULL
   );`,
  `CREATE TABLE spent_revisions (
     revision_id TEXT PRIMARY KEY,
     spent_at TEXT NOT NULL
   );`,
  `CREATE TABLE approval_requests (
     id TEXT PRIMARY KEY,
     subject TEXT NOT NULL,
     origin TEXT NOT NULL,
     requested_at TEXT NOT NULL,
     expires_at TEXT NOT NULL,
     status TEXT NOT NULL,
     decided_at TEXT,
     decided_by TEXT,
     trace_id TEXT NOT NULL,
     payload_snapshot TEXT NOT NULL
   );
   CREATE INDEX approval_requests_status_idx ON approval_requests (status, expires_at);`,
  `CREATE TABLE app_preferences (name TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  `CREATE TABLE extension_enabled (extension_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL);`,
  // Standalone and keyed by seq: facts stay the source, and a lost index re-folds from them.
  `CREATE VIRTUAL TABLE facts_fts USING fts5(body);`,
];

export class SqliteDatabase {
  readonly #connection: DatabaseSync;

  constructor(path: string) {
    this.#connection = new DatabaseSync(path);
    this.#connection.exec('PRAGMA journal_mode = WAL;');
    this.#migrate();
  }

  get connection(): DatabaseSync {
    return this.#connection;
  }

  close(): void {
    this.#connection.close();
  }

  #migrate(): void {
    this.#connection.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY);',
    );
    const row = this.#connection
      .prepare('SELECT MAX(version) AS version FROM schema_migrations')
      .get() as { version: number | null };
    const applied = row.version ?? 0;
    for (const [index, sql] of MIGRATIONS.entries()) {
      if (index < applied) continue;
      this.#connection.exec(sql);
      this.#connection
        .prepare('INSERT INTO schema_migrations (version) VALUES (?);')
        .run(index + 1);
    }
  }
}
