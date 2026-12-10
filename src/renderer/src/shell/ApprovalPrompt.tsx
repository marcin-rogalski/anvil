import { useState } from 'react';
import { Button, Dialog, MenuButton, Notice } from '@anvil/ui';
import { describeAppPreferenceChanges, getIpcClient } from '@anvil/sdk';
import type { ApprovalDto } from '@anvil/sdk';
import { getApprovalWording, getRefusalMessage } from './approvalWording';

export interface ApprovalPromptProps {
  readonly approvals: readonly ApprovalDto[];
  readonly isNoticeShown: boolean;
  readonly reviewedId: string | undefined;
  readonly onReview: (approvalId: string | undefined) => void;
}

const formatInstant = (instant: string): string => new Date(instant).toLocaleString();

export function ApprovalPrompt({
  approvals,
  isNoticeShown,
  reviewedId,
  onReview,
}: ApprovalPromptProps) {
  const [laterIds, setLaterIds] = useState<ReadonlySet<string>>(new Set());
  const [isDeciding, setIsDeciding] = useState(false);
  const [decideError, setDecideError] = useState<string | undefined>(undefined);
  // The decision's own fact drops the approval from the list before a late failure returns.
  const [decidingApproval, setDecidingApproval] = useState<ApprovalDto | undefined>(undefined);

  const prompted = approvals.find((approval) => !laterIds.has(approval.id));
  const reviewed =
    approvals.find((approval) => approval.id === reviewedId) ??
    (decidingApproval?.id === reviewedId ? decidingApproval : undefined);

  const putOff = (approvalId: string): void => {
    const pendingIds = new Set(approvals.map((approval) => approval.id));
    setLaterIds((ids) => new Set([...ids].filter((id) => pendingIds.has(id))).add(approvalId));
  };

  const closeReview = (): void => {
    if (reviewed !== undefined) putOff(reviewed.id);
    setDecidingApproval(undefined);
    setDecideError(undefined);
    onReview(undefined);
  };

  const decide = (
    approval: ApprovalDto,
    decision: 'approve' | 'reject',
    grant?: 'session' | 'always',
  ): void => {
    setDecidingApproval(approval);
    setIsDeciding(true);
    setDecideError(undefined);
    getIpcClient()
      .invoke('approvals.decide', { approvalId: approval.id, decision, grant })
      .then((response) => {
        if (response.status === 'refused') {
          setDecideError(getRefusalMessage(response.reason));
          return;
        }
        putOff(approval.id);
        setDecidingApproval(undefined);
        onReview(undefined);
      })
      .catch((error: unknown) => {
        setDecideError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => setIsDeciding(false));
  };

  const promptWording = prompted === undefined ? undefined : getApprovalWording(prompted);
  const reviewWording = reviewed === undefined ? undefined : getApprovalWording(reviewed);
  const changes =
    reviewed?.preferenceChanges === undefined
      ? []
      : describeAppPreferenceChanges(reviewed.preferenceChanges);

  return (
    <>
      {!isNoticeShown ||
      prompted === undefined ||
      promptWording === undefined ||
      reviewed !== undefined ? null : (
        <Notice
          title={promptWording.headline}
          body={promptWording.summary}
          actions={
            <>
              <Button variant="ghost" size="sm" onClick={() => putOff(prompted.id)}>
                Later
              </Button>
              <Button variant="primary" size="sm" onClick={() => onReview(prompted.id)}>
                Review the request
              </Button>
            </>
          }
        />
      )}
      <Dialog
        open={reviewed !== undefined}
        title={reviewWording?.question ?? ''}
        onClose={closeReview}
        footer={
          reviewed === undefined || reviewWording === undefined ? undefined : (
            <>
              <span className="shell-approval-reject">
                <Button
                  variant="danger"
                  disabled={isDeciding}
                  onClick={() => decide(reviewed, 'reject')}
                >
                  Reject
                </Button>
              </span>
              <Button variant="ghost" disabled={isDeciding} onClick={closeReview}>
                Decide later
              </Button>
              {reviewed.subject.kind === 'operation' && reviewed.operationClass === 'gated' ? (
                <MenuButton
                  label={reviewWording.approveLabel}
                  loading={isDeciding}
                  onAction={() => decide(reviewed, 'approve')}
                  menuLabel={`More ways to approve ${reviewWording.subjectId}`}
                  items={[
                    {
                      label: 'Approve in this session',
                      onSelect: () => decide(reviewed, 'approve', 'session'),
                    },
                    {
                      label: 'Always approve',
                      onSelect: () => decide(reviewed, 'approve', 'always'),
                    },
                  ]}
                />
              ) : (
                <Button
                  variant="primary"
                  loading={isDeciding}
                  onClick={() => decide(reviewed, 'approve')}
                >
                  {reviewWording.approveLabel}
                </Button>
              )}
            </>
          )
        }
      >
        {reviewed === undefined || reviewWording === undefined ? null : (
          <>
            <p className="shell-approval-lead">{reviewWording.consequence}</p>
            <dl className="shell-approval-facts">
              <dt>Requested by</dt>
              <dd>{reviewWording.requester}</dd>
              <dt>Subject</dt>
              <dd className="shell-approval-subject">{reviewWording.subjectId}</dd>
              {changes.length === 0 ? null : (
                <>
                  <dt>Changes</dt>
                  <dd>
                    <ul className="shell-approval-changes">
                      {changes.map((change) => (
                        <li key={change.label}>
                          {change.label}: <strong>{change.value}</strong>
                        </li>
                      ))}
                    </ul>
                  </dd>
                </>
              )}
              <dt>Asked at</dt>
              <dd>{formatInstant(reviewed.requestedAt)}</dd>
              <dt>Expires</dt>
              <dd>{reviewed.expiresNever ? 'Never' : formatInstant(reviewed.expiresAt)}</dd>
            </dl>
            {decideError === undefined ? null : (
              <p className="shell-approval-error" role="alert">
                {decideError}
              </p>
            )}
          </>
        )}
      </Dialog>
    </>
  );
}
