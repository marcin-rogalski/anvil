import type { Fact } from '../../../domain/Fact';

/** The write and read question for the log. Reads are always bounded and ordered by seq. */
export interface EventLogPort {
  append(fact: NewFact): Promise<Fact>;
  query(query: EventQuery): Promise<Fact[]>;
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
