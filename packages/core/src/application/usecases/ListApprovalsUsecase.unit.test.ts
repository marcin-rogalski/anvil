import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_PREFERENCES } from '../../domain/AppPreferences';
import type { ApprovalOrigin, ApprovalRequest } from '../../domain/ApprovalRequest';
import type { Fact } from '../../domain/Fact';
import {
  DEFAULT_OPERATION_CLASS_MAP,
  type OperationClassMap,
} from '../../domain/OperationClassMap';
import type { ApprovalConfigPort } from '../ports/adapters/ApprovalConfigPort';
import type { ApprovalRequestStorePort } from '../ports/adapters/ApprovalRequestStorePort';
import type { GetAppPreferencesPort } from '../ports/usecases/GetAppPreferencesPort';
import type { RecordEventInput, RecordEventPort } from '../ports/usecases/RecordEventPort';
import { ApprovalGateService } from '../services/ApprovalGateService';
import { EventBus } from '../services/EventBus';
import { ListApprovalsUsecase } from './ListApprovalsUsecase';

const agent: ApprovalOrigin = { kind: 'agent', agentId: 'agent-x' };

function setup(
  seeded: ApprovalRequest[],
  classes: OperationClassMap = DEFAULT_OPERATION_CLASS_MAP,
) {
  const recorded: RecordEventInput[] = [];
  const recordEvent: RecordEventPort = {
    async recordEvent(input) {
      recorded.push(input);
      const fact: Fact = {
        id: `fact-${recorded.length}`,
        seq: recorded.length,
        time: input.time ?? new Date().toISOString(),
        type: input.type,
        source: input.source,
        traceId: input.traceId,
        priority: input.priority,
        payload: input.payload,
      };
      return { status: 'recorded', fact };
    },
  };
  const saved: ApprovalRequest[] = [...seeded];
  const requests: ApprovalRequestStorePort = {
    async save(request) {
      const index = saved.findIndex((entry) => entry.id === request.id);
      if (index === -1) {
        saved.push(request);
      } else {
        saved[index] = request;
      }
    },
    async find(approvalId) {
      return saved.find((request) => request.id === approvalId);
    },
    async listPending() {
      return saved.filter((request) => request.status === 'pending');
    },
  };
  const config: ApprovalConfigPort = {
    async getOperationClasses() {
      return classes;
    },
    async saveOperationClasses() {},
  };
  const preferences: GetAppPreferencesPort = {
    async getAppPreferences() {
      return { ...DEFAULT_APP_PREFERENCES, approvalExpiryMinutes: 60 };
    },
  };
  const gate = new ApprovalGateService({
    config,
    requests,
    bus: new EventBus(recordEvent),
    preferences,
  });
  return { usecase: new ListApprovalsUsecase({ gate, requests }), saved, recorded };
}

const pendingOf = (id: string, expiresAt: string): ApprovalRequest => ({
  id,
  subject: { kind: 'flowRevision', flowId: 'gate.flow', revisionId: 'rev-2' },
  origin: agent,
  requestedAt: new Date(Date.parse(expiresAt) - 3_600_000).toISOString(),
  expiresAt,
  status: 'pending',
  payloadSnapshot: { revisionId: 'rev-2' },
  traceId: `trace-${id}`,
});

describe('ListApprovalsUsecase', () => {
  it('returns an empty list when nothing is pending', async () => {
    const { usecase } = setup([]);
    expect(await usecase.listApprovals()).toEqual({ approvals: [] });
  });

  it('lists fresh pending proposals', async () => {
    const fresh = pendingOf('approval-fresh', new Date(Date.now() + 3_600_000).toISOString());
    const { usecase } = setup([fresh]);
    const result = await usecase.listApprovals();
    expect(result.approvals).toEqual([fresh]);
  });

  it('expires stale proposals on the way out', async () => {
    const fresh = pendingOf('approval-fresh', new Date(Date.now() + 3_600_000).toISOString());
    const stale = pendingOf('approval-stale', new Date(Date.now() - 60_000).toISOString());
    const { usecase, saved, recorded } = setup([fresh, stale]);
    const result = await usecase.listApprovals();
    expect(result.approvals.map((request) => request.id)).toEqual(['approval-fresh']);
    expect(saved.find((request) => request.id === 'approval-stale')?.status).toBe('expired');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      type: 'approval.expired',
      traceId: 'trace-approval-stale',
    });
  });
});
