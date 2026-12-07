import type { ApprovalDto } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import { getApprovalWording, getRefusalMessage } from './approvalWording';

const approval = (overrides: Partial<ApprovalDto>): ApprovalDto => ({
  id: 'approval-1',
  subject: { kind: 'flowRevision', flowId: 'morning-digest', revisionId: 'rev-1' },
  origin: { kind: 'agent', agentId: 'claude-code' },
  requestedAt: '2026-12-07T07:44:18.204Z',
  expiresAt: '2026-12-08T07:44:18.204Z',
  expiresNever: false,
  status: 'pending',
  traceId: 'trace-1',
  ...overrides,
});

describe('getApprovalWording', () => {
  it('names the agent and the flow it wants to activate', () => {
    const wording = getApprovalWording(approval({}));
    expect(wording.headline).toBe('An agent is waiting for your decision');
    expect(wording.summary).toBe(
      'claude-code wants to save and activate the flow “morning-digest”.',
    );
    expect(wording.question).toBe('Save the flow “morning-digest”?');
    expect(wording.approveLabel).toBe('Approve and activate');
  });

  it('words a request a human made without naming an agent', () => {
    const wording = getApprovalWording(approval({ origin: { kind: 'human' } }));
    expect(wording.headline).toBe('A request is waiting for your decision');
    expect(wording.requester).toBe('You');
  });

  it('names the extension of a settings change and the id of an operation', () => {
    expect(
      getApprovalWording(
        approval({ subject: { kind: 'settingsChange', extensionId: 'log.explorer' } }),
      ).question,
    ).toBe('Change the settings of log.explorer?');
    expect(
      getApprovalWording(approval({ subject: { kind: 'operation', operationId: 'db.wipe' } }))
        .subjectId,
    ).toBe('db.wipe');
  });

  it('reads a preferences save as a change to the app, in the same voice', () => {
    const wording = getApprovalWording(
      approval({ subject: { kind: 'operation', operationId: 'app.preferences.save' } }),
    );
    expect(wording.summary).toBe("claude-code wants to change the app's preferences.");
    expect(wording.question).toBe("Change the app's preferences?");
    expect(wording.consequence).toBe('Approving applies the new preferences now.');
    expect(wording.approveLabel).toBe('Approve');
  });
});

describe('getRefusalMessage', () => {
  it('words the refusals the core returns, and passes an unknown one through', () => {
    expect(getRefusalMessage('alreadyDecided')).toBe('This request was already decided elsewhere.');
    expect(getRefusalMessage('quotaSpent')).toBe('The decision was refused: quotaSpent.');
    expect(getRefusalMessage(undefined)).toBe('The decision was refused.');
  });
});
