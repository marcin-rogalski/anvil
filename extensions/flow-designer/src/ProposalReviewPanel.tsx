import { useEffect, useState } from 'react';
import { Button, ErrorState, Spinner } from '@anvil/ui';
import { diffFlows, getIpcClient } from '@anvil/sdk';
import type { ApprovalDto, Flow, FlowDiff, IpcResponse } from '@anvil/sdk';
import { messageOf } from './errorMessage';
import { FlowDiffSummary } from './FlowDiffSummary';
import { findProposalApproval } from './proposalReview';

interface ProposalReviewPanelProps {
  readonly flowId: string;
  readonly proposalRevisionId: string;
  readonly activeRevisionId: string | undefined;
  readonly proposal: Flow;
  readonly onDecided: () => void;
}

const originLabel = (origin: ApprovalDto['origin']): string =>
  origin.kind === 'agent' ? `agent "${origin.agentId}"` : 'a human';

export function ProposalReviewPanel({
  flowId,
  proposalRevisionId,
  activeRevisionId,
  proposal,
  onDecided,
}: ProposalReviewPanelProps) {
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [approval, setApproval] = useState<ApprovalDto | undefined>(undefined);
  const [baseline, setBaseline] = useState<Flow | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);

  // The diff's "before" is the newest revision still marked active — the document the
  // engine runs today — not the head, which has already moved to this proposal.
  useEffect(() => {
    let live = true;
    const baselineRequest: Promise<IpcResponse<'flows.getRevision'> | undefined> =
      activeRevisionId === undefined
        ? Promise.resolve(undefined)
        : getIpcClient().invoke('flows.getRevision', { revisionId: activeRevisionId });
    Promise.all([getIpcClient().invoke('approvals.list', {}), baselineRequest])
      .then(([approvalsResponse, baselineResponse]) => {
        if (!live) return;
        setApproval(findProposalApproval(approvalsResponse.approvals, flowId, proposalRevisionId));
        setBaseline(
          baselineResponse?.status === 'ok' && baselineResponse.revision !== undefined
            ? baselineResponse.revision.content
            : undefined,
        );
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (live) setLoadError(messageOf(error));
      });
    return () => {
      live = false;
    };
  }, [flowId, proposalRevisionId, activeRevisionId]);

  const decide = async (approvalId: string, decision: ProposalDecisionKind): Promise<void> => {
    const response = await getIpcClient().invoke('approvals.decide', { approvalId, decision });
    if (response.status === 'refused') {
      throw new Error(response.reason ?? 'the decision was refused');
    }
    onDecided();
  };

  if (loadError !== undefined) {
    return <ErrorState title="The proposal could not be read" message={loadError} />;
  }
  if (!loaded) {
    return <Spinner label="Loading the proposal" />;
  }
  if (approval === undefined) {
    return (
      <div className="designer-proposal">
        <p className="designer-proposal-empty">
          No pending approval waits on this proposal — it was decided or expired already.
        </p>
      </div>
    );
  }
  return (
    <ProposalDecision
      meta={`${originLabel(approval.origin)} proposed this revision · requested ${new Date(
        approval.requestedAt,
      ).toLocaleString()} · expires ${
        approval.expiresNever ? 'never' : new Date(approval.expiresAt).toLocaleString()
      }`}
      diff={diffFlows(baseline, proposal)}
      onDecide={(decision) => decide(approval.id, decision)}
    />
  );
}

type ProposalDecisionKind = 'approve' | 'reject';

/** A pending proposal's diff and its two answers; a decision that throws shows its message. */
export function ProposalDecision({
  meta,
  diff,
  onDecide,
}: {
  meta: string;
  diff: FlowDiff;
  onDecide: (decision: ProposalDecisionKind) => Promise<void>;
}) {
  const [deciding, setDeciding] = useState(false);
  const [decideError, setDecideError] = useState<string | undefined>(undefined);

  const decide = async (decision: ProposalDecisionKind): Promise<void> => {
    if (deciding) return;
    setDeciding(true);
    setDecideError(undefined);
    try {
      await onDecide(decision);
    } catch (error: unknown) {
      setDecideError(messageOf(error));
    } finally {
      setDeciding(false);
    }
  };

  return (
    <div className="designer-proposal">
      <p className="designer-proposal-meta">{meta}</p>
      <p className="designer-proposal-diff-label">What activating this proposal would change</p>
      <FlowDiffSummary diff={diff} />
      <div className="designer-proposal-actions">
        <Button variant="primary" loading={deciding} onClick={() => void decide('approve')}>
          Approve
        </Button>
        <Button variant="secondary" disabled={deciding} onClick={() => void decide('reject')}>
          Reject
        </Button>
      </div>
      {decideError !== undefined ? (
        <p className="designer-action-error" role="alert">
          {decideError}
        </p>
      ) : null}
    </div>
  );
}
