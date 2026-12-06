import type { ApprovalOrigin } from '../../../domain/ApprovalRequest';
import type { FlowHead, FlowRevision } from '../adapters/FlowStorePort';

/**
 * Moves the flow head to a revision and marks it active. Activating a `proposed`
 * revision routes through the approval gate unless the caller is human or the class
 * map frees the operation.
 */
export interface ActivateRevisionPort {
  activateRevision(input: ActivateRevisionInput): Promise<ActivateRevisionResult>;
}

export interface ActivateRevisionInput {
  readonly revisionId: string;
  readonly traceId: string;
  readonly origin?: ApprovalOrigin | undefined;
}

export type ActivateRevisionResult =
  | { readonly status: 'activated'; readonly revision: FlowRevision; readonly head: FlowHead }
  | { readonly status: 'pending'; readonly approvalId: string; readonly expiresAt: string }
  | { readonly status: 'rejected'; readonly reason: string };
