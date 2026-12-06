import type { Fact } from '../../../domain/Fact';

/** The bounded read question for the log: every read surface asks this, never the store. */
export interface ListFactsPort {
  listFacts(input: ListFactsInput): Promise<ListFactsResult>;
}

export interface ListFactsInput {
  readonly types?: readonly string[] | undefined;
  readonly sources?: readonly string[] | undefined;
  readonly traceId?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  /** Keyset cursor: the last seq the caller already holds. */
  readonly after?: number | undefined;
  readonly limit?: number | undefined;
}

export interface ListFactsResult {
  readonly facts: readonly Fact[];
  readonly hasMore: boolean;
}
