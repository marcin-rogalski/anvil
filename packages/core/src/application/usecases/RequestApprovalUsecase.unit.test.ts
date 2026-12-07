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
import { RequestApprovalUsecase } from './RequestApprovalUsecase';

const agent: ApprovalOrigin = { kind: 'agent', agentId: 'agent-x' };
const human: ApprovalOrigin = { kind: 'human' };

function setup(classes: OperationClassMap = DEFAULT_OPERATION_CLASS_MAP) {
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
  const saved: ApprovalRequest[] = [];
  const requests: ApprovalRequestStorePort = {
    async save(request) {
      saved.push(request);
    },
    async find(approvalId) {
      return saved.filter((request) => request.id === approvalId).at(-1);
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
  return { usecase: new RequestApprovalUsecase({ gate }), recorded, saved };
}

describe('RequestApprovalUsecase', () => {
  it('refuses a human origin before the class map is consulted', async () => {
    const { usecase, saved } = setup();
    const result = await usecase.requestApproval({
      subject: { kind: 'operation', operationId: 'extension.revoke' },
      origin: human,
      payloadSnapshot: { extensionId: 'demo.extension' },
      traceId: 'trace-gate',
    });
    expect(result).toEqual({ status: 'refused', reason: 'humanOrigin' });
    expect(saved).toHaveLength(0);
  });

  it('refuses an operation the class map frees', async () => {
    const { usecase, saved } = setup();
    const result = await usecase.requestApproval({
      subject: { kind: 'operation', operationId: 'fact.list' },
      origin: agent,
      payloadSnapshot: {},
      traceId: 'trace-gate',
    });
    expect(result).toEqual({ status: 'refused', reason: 'notGated' });
    expect(saved).toHaveLength(0);
  });

  it('proposes a gated operation and hands back the pending request', async () => {
    const { usecase, recorded, saved } = setup();
    const result = await usecase.requestApproval({
      subject: { kind: 'flowRevision', flowId: 'gate.flow', revisionId: 'rev-2' },
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    expect(result.status).toBe('pending');
    if (result.status !== 'pending') {
      throw new Error('expected a pending proposal');
    }
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      id: result.approvalId,
      status: 'pending',
      origin: agent,
      traceId: 'trace-gate',
      payloadSnapshot: { revisionId: 'rev-2' },
    });
    expect(result.expiresAt).toBe(saved[0]?.expiresAt);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ type: 'approval.pending', traceId: 'trace-gate' });
  });
});
