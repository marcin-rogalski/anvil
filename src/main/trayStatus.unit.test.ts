import type { FactDto } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import { TrayStatus } from './trayStatus';

const fact = (type: string, payload: unknown): FactDto => ({
  id: 'fact-id',
  seq: 1,
  time: '2026-12-07T00:00:00.000Z',
  type,
  source: 'test',
  traceId: 'trace-id',
  payload,
});

const runStarted = (runId: string): FactDto =>
  fact('flow.run.started', { flowId: 'f', revisionId: 'r', runId });
const runCompleted = (runId: string): FactDto => fact('flow.run.completed', { runId });
const approvalPending = (approvalId: string): FactDto =>
  fact('approval.pending', { approvalId, operationId: 'op' });
const approvalApproved = (approvalId: string): FactDto =>
  fact('approval.approved', { approvalId, operationId: 'op' });
const approvalExpired = (approvalId: string): FactDto =>
  fact('approval.expired', { approvalId, operationId: 'op' });

describe('TrayStatus', () => {
  it('shows a running flow from start to its terminal fact', () => {
    const status = new TrayStatus();
    expect(status.state).toBe('idle');
    status.record(runStarted('run-1'));
    expect(status.state).toBe('active');
    status.record(runCompleted('run-1'));
    expect(status.state).toBe('idle');
  });

  it('stays active until the last of several runs ends', () => {
    const status = new TrayStatus();
    status.record(runStarted('run-1'));
    status.record(runStarted('run-2'));
    status.record(runCompleted('run-1'));
    expect(status.state).toBe('active');
    status.record(runCompleted('run-2'));
    expect(status.state).toBe('idle');
  });

  it('lets a waiting approval outweigh a running flow', () => {
    const status = new TrayStatus();
    status.record(runStarted('run-1'));
    status.record(approvalPending('approval-1'));
    expect(status.state).toBe('pending');
    status.record(approvalApproved('approval-1'));
    expect(status.state).toBe('active');
  });

  it('clears the pending state when the decision arrives, including by expiry', () => {
    const status = new TrayStatus();
    status.record(approvalPending('approval-1'));
    status.record(approvalPending('approval-2'));
    status.record(approvalExpired('approval-1'));
    expect(status.state).toBe('pending');
    status.record(approvalApproved('approval-2'));
    expect(status.state).toBe('idle');
  });

  it('seeds approvals proposed before startup', () => {
    const status = new TrayStatus();
    status.seedPendingApprovals(['approval-1']);
    expect(status.state).toBe('pending');
    status.record(approvalApproved('approval-1'));
    expect(status.state).toBe('idle');
  });

  it('ignores facts without an id and types it does not track', () => {
    const status = new TrayStatus();
    status.record(fact('flow.run.started', { runId: 7 }));
    status.record(fact('system.ping', {}));
    expect(status.state).toBe('idle');
  });
});
