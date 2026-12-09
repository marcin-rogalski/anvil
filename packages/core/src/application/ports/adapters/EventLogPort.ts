import type { Fact } from '../../../domain/Fact';

/** The write and read question for the log. List reads are bounded and ordered by seq;
 * search reads are ranked by BM25 over an index of the facts' own text. */
export interface EventLogPort {
  append(fact: NewFact): Promise<Fact>;
  query(query: EventQuery): Promise<Fact[]>;
  search(query: FactSearchQuery): Promise<FactSearchHit[]>;
}

export interface NewFact {
  readonly time: string;
  readonly type: string;
  readonly source: string;
  readonly traceId: string;
  readonly spanId?: string | undefined;
  readonly parentSpanId?: string | undefined;
  readonly priority?: Fact['priority'];
  readonly payload: unknown;
}

/** Keyset pagination on seq: `after` is the last seq seen, never an offset. */
export interface EventQuery {
  readonly types?: readonly string[] | undefined;
  readonly sources?: readonly string[] | undefined;
  readonly traceId?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly after?: number | undefined;
  readonly limit?: number | undefined;
  /** Read direction: `desc` answers for the latest rows, `asc` (the default) for the oldest. */
  readonly order?: 'asc' | 'desc' | undefined;
}

/** The full-text question for the log: words matched against every fact's own text. */
export interface FactSearchQuery {
  readonly query: string;
  readonly types?: readonly string[] | undefined;
  readonly limit?: number | undefined;
}

export interface FactSearchHit {
  readonly fact: Fact;
  /** The matching text with the matched words marked, for showing the hit to a person. */
  readonly snippet: string;
  /** The BM25 score: lower is the better match. */
  readonly rank: number;
}
