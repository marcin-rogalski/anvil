import type { ApprovalDto } from '@anvil/sdk';

export function findProposalApproval(
  approvals: readonly ApprovalDto[],
  flowId: string,
  revisionId: string,
): ApprovalDto | undefined {
  return approvals.find(
    (approval) =>
      approval.status === 'pending' &&
      approval.subject.kind === 'flowRevision' &&
      approval.subject.flowId === flowId &&
      approval.subject.revisionId === revisionId,
  );
}
