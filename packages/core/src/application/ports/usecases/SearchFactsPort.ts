import type { Fact } from '../../../domain/Fact';

/** The full-text read question for the log: every search surface asks this, never the store. */
export interface SearchFactsPort {
  searchFacts(input: SearchFactsInput): Promise<SearchFactsResult>;
}

export interface SearchFactsInput {
  /** The words to find; they match as an implicit AND over each fact's own text. */
  readonly query: string;
  readonly types?: readonly string[] | undefined;
  readonly limit?: number | undefined;
}

export interface SearchFactsHit {
  readonly fact: Fact;
  /** The matching text with the matched words marked. */
  readonly snippet: string;
  /** The BM25 score: lower is the better match. */
  readonly rank: number;
}

export interface SearchFactsResult {
  readonly hits: readonly SearchFactsHit[];
}
