import { createHash } from 'node:crypto';
import { flowSchema } from '@anvil/sdk';
import type {
  AppendFlowRevisionInput,
  FlowAuthor,
  FlowHead,
  FlowHeadFilter,
  FlowHeadStatus,
  FlowRevision,
  FlowRevisionStatus,
  FlowStorePort,
  SetFlowHeadInput,
} from '../../application/ports/adapters/FlowStorePort';
import type { SqliteDatabase } from '../SqliteDatabase';

interface RevisionRow {
  revision_id: string;
  flow_id: string;
  content: string;
  status: string;
  author: string;
  created_at: string;
}

interface HeadRow {
  flow_id: string;
  revision_id: string;
  status: string;
}

const REVISION_COLUMNS =
  'revision_id, flow_id, content, status, author, created_at FROM flow_revisions';

export class SqliteFlowStore implements FlowStorePort {
  readonly #db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.#db = db;
  }

  async appendRevision(input: AppendFlowRevisionInput): Promise<FlowRevision> {
    const content = this.#canonicalJson(input.flow);
    const revisionId = createHash('sha256').update(content).digest('hex');
    this.#db.connection
      .prepare(
        `INSERT OR IGNORE INTO flow_revisions (revision_id, flow_id, content, status, author, created_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
      )
      .run(
        revisionId,
        input.flow.id,
        content,
        input.status,
        input.author,
        new Date().toISOString(),
      );
    const row = this.#db.connection
      .prepare(`SELECT ${REVISION_COLUMNS} WHERE revision_id = ?;`)
      .get(revisionId) as RevisionRow;
    return this.#toRevision(row);
  }

  async setHead(input: SetFlowHeadInput): Promise<FlowHead> {
    this.#db.connection
      .prepare(
        `INSERT INTO flows (flow_id, revision_id, status) VALUES (?, ?, ?)
         ON CONFLICT (flow_id) DO UPDATE SET revision_id = excluded.revision_id, status = excluded.status;`,
      )
      .run(input.flowId, input.revisionId, input.status);
    return { flowId: input.flowId, revisionId: input.revisionId, status: input.status };
  }

  async findHead(flowId: string): Promise<FlowHead | undefined> {
    const row = this.#db.connection
      .prepare('SELECT flow_id, revision_id, status FROM flows WHERE flow_id = ?;')
      .get(flowId) as HeadRow | undefined;
    return row ? this.#toHead(row) : undefined;
  }

  async listHeads(filter?: FlowHeadFilter): Promise<FlowHead[]> {
    const rows = filter?.status
      ? (this.#db.connection
          .prepare(
            'SELECT flow_id, revision_id, status FROM flows WHERE status = ? ORDER BY flow_id ASC;',
          )
          .all(filter.status) as HeadRow[])
      : (this.#db.connection
          .prepare('SELECT flow_id, revision_id, status FROM flows ORDER BY flow_id ASC;')
          .all() as HeadRow[]);
    return rows.map((row) => this.#toHead(row));
  }

  async getRevision(revisionId: string): Promise<FlowRevision | undefined> {
    const row = this.#db.connection
      .prepare(`SELECT ${REVISION_COLUMNS} WHERE revision_id = ?;`)
      .get(revisionId) as RevisionRow | undefined;
    return row ? this.#toRevision(row) : undefined;
  }

  async listRevisions(flowId: string): Promise<FlowRevision[]> {
    const rows = this.#db.connection
      .prepare(`SELECT ${REVISION_COLUMNS} WHERE flow_id = ? ORDER BY created_at ASC;`)
      .all(flowId) as RevisionRow[];
    return rows.map((row) => this.#toRevision(row));
  }

  async markRevisionSpent(revisionId: string): Promise<void> {
    this.#db.connection
      .prepare(
        `INSERT INTO spent_revisions (revision_id, spent_at) VALUES (?, ?)
         ON CONFLICT (revision_id) DO NOTHING;`,
      )
      .run(revisionId, new Date().toISOString());
  }

  async isRevisionSpent(revisionId: string): Promise<boolean> {
    const row = this.#db.connection
      .prepare('SELECT revision_id FROM spent_revisions WHERE revision_id = ?;')
      .get(revisionId) as { revision_id: string } | undefined;
    return row !== undefined;
  }

  // Stable key order at every depth: the same document written with keys in any order
  // must hash to the same revision id, or dedup and history both break.
  #canonicalJson(value: unknown): string {
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value) ?? 'null';
    }
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.#canonicalJson(item)).join(',')}]`;
    }
    const record = value as Record<string, unknown>;
    const entries = Object.entries(record)
      .filter((entry) => entry[1] !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${this.#canonicalJson(item)}`).join(',')}}`;
  }

  #toRevision(row: RevisionRow): FlowRevision {
    return {
      revisionId: row.revision_id,
      flowId: row.flow_id,
      content: flowSchema.parse(JSON.parse(row.content)),
      status: row.status as FlowRevisionStatus,
      author: row.author as FlowAuthor,
      createdAt: row.created_at,
    };
  }

  #toHead(row: HeadRow): FlowHead {
    return {
      flowId: row.flow_id,
      revisionId: row.revision_id,
      status: row.status as FlowHeadStatus,
    };
  }
}
