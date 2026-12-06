import { APPROVAL_PENDING } from '@anvil/core';
import { z } from 'zod';
import type { FactDto } from '@anvil/sdk';

/** The system notification for a pending approval: a title and one line naming the proposal. */
export interface ApprovalNotification {
  readonly title: string;
  readonly body: string;
}

// The read side of the pending fact: enough to say who proposes what. A payload crosses
// every boundary as unknown, so the notification validates what it reads.
const pendingApproval = z.object({
  subject: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('flowRevision'), flowId: z.string() }),
    z.object({ kind: z.literal('settingsChange'), extensionId: z.string() }),
    z.object({ kind: z.literal('operation'), operationId: z.string() }),
  ]),
  origin: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('human') }),
    z.object({ kind: z.literal('agent'), agentId: z.string() }),
  ]),
});

type PendingApproval = z.infer<typeof pendingApproval>;

// A critical pending approval is the one fact a human must not miss: the notification is
// mechanical, the Approvals view carries the detail. Any other fact stays silent.
export function notificationFrom(fact: FactDto): ApprovalNotification | undefined {
  if (fact.type !== APPROVAL_PENDING.type || fact.priority !== 'critical') {
    return undefined;
  }
  const parsed = pendingApproval.safeParse(fact.payload);
  if (!parsed.success) {
    return undefined;
  }
  const { subject, origin } = parsed.data;
  return {
    title: 'Approval needed',
    body: `${describeOrigin(origin)} proposes ${describeSubject(subject)}.`,
  };
}

function describeOrigin(origin: PendingApproval['origin']): string {
  return origin.kind === 'agent' ? `Agent "${origin.agentId}"` : 'A human';
}

function describeSubject(subject: PendingApproval['subject']): string {
  switch (subject.kind) {
    case 'flowRevision':
      return `the activation of flow "${subject.flowId}"`;
    case 'settingsChange':
      return `a settings change for "${subject.extensionId}"`;
    case 'operation':
      return `the operation "${subject.operationId}"`;
  }
}
