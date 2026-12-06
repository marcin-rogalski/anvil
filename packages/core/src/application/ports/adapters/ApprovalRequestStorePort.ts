import type { ApprovalRequest } from '../../../domain/ApprovalRequest';

/**
 * The gate's memory between proposal and decision; `listPending` returns pending
 * requests oldest first.
 */
export interface ApprovalRequestStorePort {
  save(request: ApprovalRequest): Promise<void>;
  find(approvalId: string): Promise<ApprovalRequest | undefined>;
  listPending(): Promise<ApprovalRequest[]>;
}
