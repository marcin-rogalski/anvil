import type { ApprovalOrigin, ApprovalSubject } from '../../../domain/ApprovalRequest';

/**
 * The gate's proposal entry: a gated operation from a non-human origin becomes a pending
 * request and executes nothing until a human decides.
 */
export interface RequestApprovalPort {
  requestApproval(input: RequestApprovalInput): Promise<RequestApprovalResult>;
}

export interface RequestApprovalInput {
  readonly subject: ApprovalSubject;
  readonly origin: ApprovalOrigin;
  readonly payloadSnapshot: unknown;
  readonly traceId: string;
}

export type RequestApprovalResult =
  | { readonly status: 'pending'; readonly approvalId: string; readonly expiresAt: string }
  | { readonly status: 'refused'; readonly reason: 'notGated' | 'humanOrigin' };
