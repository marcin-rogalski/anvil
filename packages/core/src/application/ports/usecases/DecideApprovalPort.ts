import type { ApprovalOrigin, ApprovalRequest } from '../../../domain/ApprovalRequest';

/**
 * The human decision on a pending proposal: approve executes the frozen action, reject
 * leaves nothing executed, and an expired request can never execute.
 */
export interface DecideApprovalPort {
  decideApproval(input: DecideApprovalInput): Promise<DecideApprovalResult>;
}

export interface DecideApprovalInput {
  readonly approvalId: string;
  readonly decision: 'approve' | 'reject';
  readonly decidedBy?: ApprovalOrigin | undefined;
}

export type DecideApprovalResult =
  | { readonly status: 'decided'; readonly approval: ApprovalRequest }
  | {
      readonly status: 'refused';
      readonly reason: 'unknownApproval' | 'alreadyDecided' | 'expired';
    };
