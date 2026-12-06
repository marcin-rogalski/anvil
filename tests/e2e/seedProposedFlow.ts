import { DatabaseSync } from 'node:sqlite';
import type { Flow } from '@anvil/sdk';

/**
 * Writes a proposed flow revision and the head that has already moved to it, exactly as
 * an agent save leaves them. The e2e runs it after launch, so the app owns the schema;
 * a column rename breaks the insert loudly.
 */
export function seedProposedFlow(dbPath: string, revisionId: string, flow: Flow): void {
  const db = new DatabaseSync(dbPath);
  try {
    // node:sqlite ships no busy timeout; the app's own connection may still be writing.
    db.exec('PRAGMA busy_timeout = 10000;');
    db.prepare(
      `INSERT INTO flow_revisions (revision_id, flow_id, content, status, author, created_at)
       VALUES (?, ?, ?, 'proposed', 'agent', ?)`,
    ).run(revisionId, flow.id, JSON.stringify(flow), new Date().toISOString());
    db.prepare(`INSERT INTO flows (flow_id, revision_id, status) VALUES (?, ?, 'proposed')`).run(
      flow.id,
      revisionId,
    );
  } finally {
    db.close();
  }
}
