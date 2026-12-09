import { randomBytes } from 'node:crypto';
import type {
  EventLogPort,
  EventQuery,
  FactSearchHit,
  FactSearchQuery,
  NewFact,
} from '../../application/ports/adapters/EventLogPort';
import type { Fact, FactPriority } from '../../domain/Fact';
import type { SqliteDatabase } from '../SqliteDatabase';

type FactRow = {
  seq: number;
  id: string;
  time: string;
  type: string;
  source: string;
  trace_id: string;
  span_id: string | null;
  parent_span_id: string | null;
  priority: string | null;
  payload: string;
};

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export class SqliteEventLog implements EventLogPort {
  readonly #db: SqliteDatabase;
  readonly #defaultLimit = 100;
  readonly #maxLimit = 1000;
  #backfilled = false;

  constructor(db: SqliteDatabase) {
    this.#db = db;
  }

  async append(fact: NewFact): Promise<Fact> {
    const id = this.#generateId();
    const info = this.#db.connection
      .prepare(
        `INSERT INTO facts (id, time, type, source, trace_id, span_id, parent_span_id, priority, payload)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        id,
        fact.time,
        fact.type,
        fact.source,
        fact.traceId,
        fact.spanId ?? null,
        fact.parentSpanId ?? null,
        fact.priority ?? null,
        JSON.stringify(fact.payload),
      );
    const seq = Number(info.lastInsertRowid);
    this.#index(seq, fact.type, fact.payload);
    return {
      id,
      seq,
      time: fact.time,
      type: fact.type,
      source: fact.source,
      traceId: fact.traceId,
      spanId: fact.spanId,
      parentSpanId: fact.parentSpanId,
      priority: fact.priority,
      payload: fact.payload,
    };
  }

  async query(query: EventQuery): Promise<Fact[]> {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (query.types?.length) {
      const clauses = query.types.map((type) => {
        if (type.endsWith('*')) {
          params.push(`${type.slice(0, -1)}%`);
          return 'type LIKE ?';
        }
        params.push(type);
        return 'type = ?';
      });
      where.push(`(${clauses.join(' OR ')})`);
    }
    if (query.sources?.length) {
      where.push(`source IN (${query.sources.map(() => '?').join(', ')})`);
      params.push(...query.sources);
    }
    if (query.traceId) {
      where.push('trace_id = ?');
      params.push(query.traceId);
    }
    if (query.from) {
      where.push('time >= ?');
      params.push(query.from);
    }
    if (query.to) {
      where.push('time <= ?');
      params.push(query.to);
    }
    if (query.after !== undefined) {
      where.push('seq > ?');
      params.push(query.after);
    }
    const limit = Math.min(query.limit ?? this.#defaultLimit, this.#maxLimit);
    const direction = query.order === 'desc' ? 'DESC' : 'ASC';
    const filter = where.length ? ` WHERE ${where.join(' AND ')}` : '';
    const rows = this.#db.connection
      .prepare(
        `SELECT seq, id, time, type, source, trace_id, span_id, parent_span_id, priority, payload
         FROM facts${filter} ORDER BY seq ${direction} LIMIT ?;`,
      )
      .all(...params, limit) as FactRow[];
    return rows.map((row) => this.#toFact(row));
  }

  async search(query: FactSearchQuery): Promise<FactSearchHit[]> {
    await this.#backfill();
    const match = this.#buildMatch(query.query);
    if (match === '') {
      return [];
    }
    const where = ['facts_fts MATCH ?'];
    const params: (string | number)[] = [match];
    if (query.types?.length) {
      where.push(`facts.type IN (${query.types.map(() => '?').join(', ')})`);
      params.push(...query.types);
    }
    const limit = Math.min(query.limit ?? 20, this.#maxLimit);
    const rows = this.#db.connection
      .prepare(
        `SELECT facts.seq, facts.id, facts.time, facts.type, facts.source, facts.trace_id,
                facts.span_id, facts.parent_span_id, facts.priority, facts.payload,
                snippet(facts_fts, 0, '<mark>', '</mark>', '…', 12) AS snippet,
                bm25(facts_fts) AS rank
         FROM facts_fts
         JOIN facts ON facts.rowid = facts_fts.rowid
         WHERE ${where.join(' AND ')}
         ORDER BY rank
         LIMIT ?;`,
      )
      .all(...params, limit) as (FactRow & { snippet: string; rank: number })[];
    return rows.map((row) => ({ fact: this.#toFact(row), snippet: row.snippet, rank: row.rank }));
  }

  // The index repairs itself on a process's first read or write: facts whose rows went
  // missing (a crash between the inserts, a pre-index database) must not leave search stale.
  async #backfill(): Promise<void> {
    if (this.#backfilled) {
      return;
    }
    this.#backfilled = true;
    const row = this.#db.connection.prepare('SELECT max(rowid) AS last FROM facts_fts;').get() as {
      last: number | null;
    };
    const missing = this.#db.connection
      .prepare('SELECT seq, type, payload FROM facts WHERE seq > ? ORDER BY seq;')
      .all(row.last ?? 0) as { seq: number; type: string; payload: string }[];
    for (const entry of missing) {
      this.#index(entry.seq, entry.type, JSON.parse(entry.payload) as unknown);
    }
  }

  #index(seq: number, type: string, payload: unknown): void {
    this.#db.connection
      .prepare('INSERT INTO facts_fts (rowid, body) VALUES (?, ?);')
      .run(seq, this.#indexText(type, payload));
  }

  // The indexed text is the fact type and every string the payload carries, so the
  // conversation a fact holds is searchable without the JSON syntax around it.
  #indexText(type: string, payload: unknown): string {
    const parts: string[] = [type];
    this.#collectStrings(payload, parts);
    return parts.join(' ');
  }

  #collectStrings(value: unknown, out: string[]): void {
    if (typeof value === 'string') {
      out.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        this.#collectStrings(item, out);
      }
    } else if (value !== null && typeof value === 'object') {
      for (const item of Object.values(value)) {
        this.#collectStrings(item, out);
      }
    }
  }

  // The caller's words become quoted tokens, so FTS syntax in a query — quotes,
  // parentheses, column filters — is matched as text and never parsed as a command.
  #buildMatch(query: string): string {
    return query
      .trim()
      .split(/\s+/)
      .filter((token) => token !== '')
      .map((token) => `"${token.replaceAll('"', '""')}"`)
      .join(' ');
  }

  #toFact(row: FactRow): Fact {
    return {
      id: row.id,
      seq: row.seq,
      time: row.time,
      type: row.type,
      source: row.source,
      traceId: row.trace_id,
      spanId: row.span_id ?? undefined,
      parentSpanId: row.parent_span_id ?? undefined,
      priority: (row.priority as FactPriority | null) ?? undefined,
      payload: JSON.parse(row.payload) as unknown,
    };
  }

  // ULID: 48-bit millisecond timestamp plus 80 bits of randomness, Crockford base32.
  #generateId(): string {
    const base32 = (value: bigint, length: number): string => {
      let rest = value;
      let out = '';
      for (let index = 0; index < length; index += 1) {
        out = CROCKFORD[Number(rest % 32n)] + out;
        rest /= 32n;
      }
      return out;
    };
    const time = base32(BigInt(Date.now()), 10);
    const entropy = randomBytes(10).reduce((acc, byte) => (acc << 8n) | BigInt(byte), 0n);
    return time + base32(entropy, 16);
  }
}
