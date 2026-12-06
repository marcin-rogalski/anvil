import type { FlowHead, FlowRevision } from '../adapters/FlowStorePort';

/**
 * Moves the flow head back to an older revision. History is never rewritten:
 * the old content already has its revision, and the head simply points at it again.
 */
export interface RevertToRevisionPort {
  revertToRevision(input: RevertToRevisionInput): Promise<RevertToRevisionResult>;
}

export interface RevertToRevisionInput {
  readonly revisionId: string;
  readonly traceId: string;
}

export type RevertToRevisionResult =
  | { readonly status: 'reverted'; readonly revision: FlowRevision; readonly head: FlowHead }
  | { readonly status: 'rejected'; readonly reason: string };
