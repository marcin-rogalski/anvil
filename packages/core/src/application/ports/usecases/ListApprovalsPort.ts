import type { ApprovalRequest } from '../../../domain/ApprovalRequest';

/** The gate's pending proposals, oldest first; stale ones expire on the way out. */
export interface ListApprovalsPort {
  listApprovals(): Promise<ListApprovalsResult>;
}

export interface ListApprovalsResult {
  readonly approvals: readonly ApprovalRequest[];
}
