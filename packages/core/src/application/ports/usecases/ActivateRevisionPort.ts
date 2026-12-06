import type { FlowHead, FlowRevision } from '../adapters/FlowStorePort';

/**
 * Moves the flow head to a revision and marks it active — the approval act.
 * The revision must exist; the approval gate itself arrives in epic 15.
 */
export interface ActivateRevisionPort {
  activateRevision(input: ActivateRevisionInput): Promise<ActivateRevisionResult>;
}

export interface ActivateRevisionInput {
  readonly revisionId: string;
  readonly traceId: string;
}

export type ActivateRevisionResult =
  | { readonly status: 'activated'; readonly revision: FlowRevision; readonly head: FlowHead }
  | { readonly status: 'rejected'; readonly reason: string };
