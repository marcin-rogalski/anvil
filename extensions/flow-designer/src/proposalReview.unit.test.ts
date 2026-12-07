import { describe, expect, it } from 'vitest';
import type { ApprovalDto } from '@anvil/sdk';
import { findProposalApproval } from './proposalReview';

const pending = (overrides: Partial<ApprovalDto> = {}): ApprovalDto => ({
  id: 'approval-1',
  subject: { kind: 'flowRevision', flowId: 'demo.flow', revisionId: 'rev-1' },
  origin: { kind: 'agent', agentId: 'agent-x' },
  requestedAt: '2026-12-07T10:00:00.000Z',
  expiresAt: '2026-12-07T11:00:00.000Z',
  expiresNever: false,
  status: 'pending',
  traceId: 'trace-1',
  ...overrides,
});

describe('findProposalApproval', () => {
  it('finds the pending activation approval naming the flow and revision', () => {
    const approval = pending();
    expect(findProposalApproval([approval], 'demo.flow', 'rev-1')).toBe(approval);
  });

  it('returns undefined when nothing is pending', () => {
    expect(findProposalApproval([], 'demo.flow', 'rev-1')).toBeUndefined();
  });

  it('ignores an approval naming another revision', () => {
    const approval = pending({
      subject: { kind: 'flowRevision', flowId: 'demo.flow', revisionId: 'rev-2' },
    });
    expect(findProposalApproval([approval], 'demo.flow', 'rev-1')).toBeUndefined();
  });

  it('ignores an approval naming another flow', () => {
    const approval = pending({
      subject: { kind: 'flowRevision', flowId: 'other.flow', revisionId: 'rev-1' },
    });
    expect(findProposalApproval([approval], 'demo.flow', 'rev-1')).toBeUndefined();
  });

  it('ignores a settings-change proposal', () => {
    const approval = pending({
      subject: { kind: 'settingsChange', extensionId: 'demo.flow' },
    });
    expect(findProposalApproval([approval], 'demo.flow', 'rev-1')).toBeUndefined();
  });

  it('ignores an approval a decision already moved on', () => {
    for (const status of ['approved', 'rejected', 'expired'] as const) {
      const approval = pending({ status });
      expect(findProposalApproval([approval], 'demo.flow', 'rev-1')).toBeUndefined();
    }
  });

  it('returns the first match when several pendings name one proposal', () => {
    const first = pending();
    const second = pending({ id: 'approval-2' });
    expect(findProposalApproval([first, second], 'demo.flow', 'rev-1')).toBe(first);
  });
});
