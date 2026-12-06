import { DatabaseSync } from 'node:sqlite';

export interface SeedFact {
  readonly id: string;
  readonly time: string;
  readonly type: string;
  readonly source: string;
  readonly traceId: string;
  readonly spanId?: string | undefined;
  readonly parentSpanId?: string | undefined;
  readonly priority?: string | undefined;
  readonly payload?: unknown;
}

/**
 * Writes facts straight into the log the app just created and migrated. The e2e runs
 * it after launch, so the app owns the schema; a column rename breaks the insert loudly.
 */
export function seedFacts(dbPath: string, facts: readonly SeedFact[]): void {
  const db = new DatabaseSync(dbPath);
  try {
    // node:sqlite ships no busy timeout; the app's own connection may still be writing.
    db.exec('PRAGMA busy_timeout = 10000;');
    const insert = db.prepare(
      `INSERT INTO facts (id, time, type, source, trace_id, span_id, parent_span_id, priority, payload)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const fact of facts) {
      insert.run(
        fact.id,
        fact.time,
        fact.type,
        fact.source,
        fact.traceId,
        fact.spanId ?? null,
        fact.parentSpanId ?? null,
        fact.priority ?? null,
        JSON.stringify(fact.payload ?? {}),
      );
    }
  } finally {
    db.close();
  }
}
