import type { ApprovalDto } from '@anvil/sdk';

export interface ApprovalWording {
  readonly headline: string;
  readonly summary: string;
  readonly question: string;
  readonly consequence: string;
  readonly requester: string;
  readonly subjectId: string;
  readonly approveLabel: string;
}

interface SubjectWording {
  readonly action: string;
  readonly question: string;
  readonly consequence: string;
  readonly subjectId: string;
  readonly approveLabel: string;
}

function getSubjectWording(subject: ApprovalDto['subject']): SubjectWording {
  switch (subject.kind) {
    case 'flowRevision':
      return {
        action: `save and activate the flow “${subject.flowId}”`,
        question: `Save the flow “${subject.flowId}”?`,
        consequence: 'Approving saves it and makes it active. It runs on its own from then on.',
        subjectId: subject.flowId,
        approveLabel: 'Approve and activate',
      };
    case 'settingsChange':
      return {
        action: `change the settings of ${subject.extensionId}`,
        question: `Change the settings of ${subject.extensionId}?`,
        consequence: 'Approving applies the new settings now.',
        subjectId: subject.extensionId,
        approveLabel: 'Approve',
      };
    case 'operation':
      if (subject.operationId === 'app.preferences.save') {
        return {
          action: "change the app's preferences",
          question: "Change the app's preferences?",
          consequence: 'Approving applies the new preferences now.',
          subjectId: subject.operationId,
          approveLabel: 'Approve',
        };
      }
      return {
        action: `run ${subject.operationId}`,
        question: `Run ${subject.operationId}?`,
        consequence: 'Approving runs it now.',
        subjectId: subject.operationId,
        approveLabel: 'Approve',
      };
  }
}

export function getApprovalWording(approval: ApprovalDto): ApprovalWording {
  const subject = getSubjectWording(approval.subject);
  if (approval.origin.kind === 'agent') {
    return {
      ...subject,
      headline: 'An agent is waiting for your decision',
      summary: `${approval.origin.agentId} wants to ${subject.action}.`,
      requester: `${approval.origin.agentId}, an agent`,
    };
  }
  return {
    ...subject,
    headline: 'A request is waiting for your decision',
    summary: `A request to ${subject.action} needs your approval.`,
    requester: 'You',
  };
}

const REFUSAL_MESSAGES: Readonly<Record<string, string>> = {
  alreadyDecided: 'This request was already decided elsewhere.',
  expired: 'This request expired before your decision.',
  unknownApproval: 'This request no longer exists.',
};

export function getRefusalMessage(reason: string | undefined): string {
  if (reason === undefined) return 'The decision was refused.';
  return REFUSAL_MESSAGES[reason] ?? `The decision was refused: ${reason}.`;
}
