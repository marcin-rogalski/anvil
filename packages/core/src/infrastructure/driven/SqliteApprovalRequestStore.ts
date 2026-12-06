import type {
  ApprovalOrigin,
  ApprovalRequest,
  ApprovalStatus,
  ApprovalSubject,
} from '../../domain/ApprovalRequest';
import type { ApprovalRequestStorePort } from '../../application/ports/adapters/ApprovalRequestStorePort';
import type { SqliteDatabase } from '../SqliteDatabase';

type ApprovalRequestRow = {
  id: string;
  subject: string;
  origin: string;
  requested_at: string;
  expires_at: string;
  status: string;
  decided_at: string | null;
  decided_by: string | null;
  trace_id: string;
  payload_snapshot: string;
};

export class SqliteApprovalRequestStore implements ApprovalRequestStorePort {
  readonly #db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.#db = db;
  }

  async save(request: ApprovalRequest): Promise<void> {
    this.#db.connection
      .prepare(
        `INSERT INTO approval_requests (id, subject, origin, requested_at, expires_at, status, decided_at, decided_by, trace_id, payload_snapshot)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           subject = excluded.subject,
           origin = excluded.origin,
           requested_at = excluded.requested_at,
           expires_at = excluded.expires_at,
           status = excluded.status,
           decided_at = excluded.decided_at,
           decided_by = excluded.decided_by,
           trace_id = excluded.trace_id,
           payload_snapshot = excluded.payload_snapshot;`,
      )
      .run(
        request.id,
        JSON.stringify(request.subject),
        JSON.stringify(request.origin),
        request.requestedAt,
        request.expiresAt,
        request.status,
        request.decidedAt ?? null,
        request.decidedBy === undefined ? null : JSON.stringify(request.decidedBy),
        request.traceId,
        JSON.stringify(request.payloadSnapshot ?? null),
      );
  }

  async find(approvalId: string): Promise<ApprovalRequest | undefined> {
    const row = this.#db.connection
      .prepare(
        `SELECT id, subject, origin, requested_at, expires_at, status, decided_at, decided_by, trace_id, payload_snapshot
         FROM approval_requests WHERE id = ?;`,
      )
      .get(approvalId) as ApprovalRequestRow | undefined;
    return row ? this.#toRequest(row) : undefined;
  }

  async listPending(): Promise<ApprovalRequest[]> {
    const rows = this.#db.connection
      .prepare(
        `SELECT id, subject, origin, requested_at, expires_at, status, decided_at, decided_by, trace_id, payload_snapshot
         FROM approval_requests WHERE status = 'pending' ORDER BY requested_at, id;`,
      )
      .all() as ApprovalRequestRow[];
    return rows.map((row) => this.#toRequest(row));
  }

  #toRequest(row: ApprovalRequestRow): ApprovalRequest {
    return {
      id: row.id,
      subject: JSON.parse(row.subject) as ApprovalSubject,
      origin: JSON.parse(row.origin) as ApprovalOrigin,
      requestedAt: row.requested_at,
      expiresAt: row.expires_at,
      status: row.status as ApprovalStatus,
      payloadSnapshot: JSON.parse(row.payload_snapshot),
      traceId: row.trace_id,
      decidedAt: row.decided_at ?? undefined,
      decidedBy:
        row.decided_by === null ? undefined : (JSON.parse(row.decided_by) as ApprovalOrigin),
    };
  }
}
