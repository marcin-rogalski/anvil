import { describe, expect, it } from 'vitest';
import {
  NEVER_EXPIRES_AT,
  isNeverExpiring,
  type ApprovalOrigin,
  type ApprovalRequest,
} from '../../domain/ApprovalRequest';
import type { Fact } from '../../domain/Fact';
import {
  DEFAULT_OPERATION_CLASS_MAP,
  type OperationClassMap,
} from '../../domain/OperationClassMap';
import type { ApprovalConfigPort } from '../ports/adapters/ApprovalConfigPort';
import type { ApprovalRequestStorePort } from '../ports/adapters/ApprovalRequestStorePort';
import type { AppPreferenceStorePort } from '../ports/adapters/AppPreferenceStorePort';
import type { RecordEventInput, RecordEventPort } from '../ports/usecases/RecordEventPort';
import { ApprovalGateService } from './ApprovalGateService';
import { EventBus } from './EventBus';

const agent: ApprovalOrigin = { kind: 'agent', agentId: 'agent-x' };
const human: ApprovalOrigin = { kind: 'human' };

function setup(
  classes: OperationClassMap = DEFAULT_OPERATION_CLASS_MAP,
  storedPreferences: Record<string, unknown> = { approvalExpiryMinutes: 60 },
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
  const saved: ApprovalRequest[] = [];
  const requests: ApprovalRequestStorePort = {
    async save(request) {
      saved.push(request);
    },
    async find(approvalId) {
      return saved.filter((request) => request.id === approvalId).at(-1);
    },
    async listPending() {
      const latest = new Map<string, ApprovalRequest>();
      for (const request of saved) {
        latest.set(request.id, request);
      }
      return [...latest.values()].filter((request) => request.status === 'pending');
    },
  };
  const config: ApprovalConfigPort = {
    async getOperationClasses() {
      return classes;
    },
    async saveOperationClasses() {},
  };
  const preferenceStore: AppPreferenceStorePort = {
    async get() {
      return storedPreferences;
    },
    async save() {},
  };
  const gate = new ApprovalGateService({
    config,
    requests,
    bus: new EventBus(recordEvent),
    preferenceStore,
  });
  return { gate, recorded, saved };
}

const flowSubject = { kind: 'flowRevision', flowId: 'gate.flow', revisionId: 'rev-2' } as const;

describe('ApprovalGateService', () => {
  it('routes a free operation to execution for any origin', async () => {
    const { gate } = setup();
    expect(await gate.route('fact.list', agent)).toEqual({ action: 'execute' });
  });

  it('routes a gated operation from an agent to a proposal', async () => {
    const { gate } = setup();
    expect(await gate.route('extension.settings.save', agent)).toEqual({
      action: 'propose',
      operationClass: 'gated',
    });
  });

  it('routes a humanAlways operation from an agent to a proposal', async () => {
    const { gate } = setup();
    expect(await gate.route('extension.revoke', agent)).toEqual({
      action: 'propose',
      operationClass: 'humanAlways',
    });
  });

  it('routes every operation from a human to execution', async () => {
    const { gate } = setup();
    expect(await gate.route('extension.revoke', human)).toEqual({ action: 'execute' });
  });

  it('executes a gated operation the human granted for the session', async () => {
    const { gate } = setup();
    gate.grantOperationForSession('extension.settings.save');
    expect(await gate.route('extension.settings.save', agent)).toEqual({ action: 'execute' });
  });

  it('executes a gated operation the human always approved in the preferences', async () => {
    const { gate } = setup(DEFAULT_OPERATION_CLASS_MAP, {
      approvalExpiryMinutes: 60,
      alwaysApprovedOperationIds: ['extension.settings.save'],
    });
    expect(await gate.route('extension.settings.save', agent)).toEqual({ action: 'execute' });
  });

  it('never grants a humanAlways operation, however it was granted', async () => {
    const { gate } = setup(DEFAULT_OPERATION_CLASS_MAP, {
      approvalExpiryMinutes: 60,
      alwaysApprovedOperationIds: ['extension.revoke'],
    });
    gate.grantOperationForSession('extension.revoke');
    expect(await gate.route('extension.revoke', agent)).toEqual({
      action: 'propose',
      operationClass: 'humanAlways',
    });
  });

  it('classifies an unknown operation as gated', async () => {
    const { gate } = setup();
    expect(await gate.route('mystery.operation', agent)).toEqual({
      action: 'propose',
      operationClass: 'gated',
    });
  });

  it('saves a pending proposal that expires after the configured ttl', async () => {
    const { gate, saved } = setup();
    const request = await gate.propose({
      subject: flowSubject,
      operationId: 'flow.activate',
      operationClass: 'gated',
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      id: request.id,
      status: 'pending',
      origin: agent,
      traceId: 'trace-gate',
    });
    const ttlMs = Date.parse(request.expiresAt) - Date.parse(request.requestedAt);
    expect(ttlMs).toBe(60 * 60_000);
  });

  it('gives a proposal the never-expiring instant when the preference is never', async () => {
    const { gate } = setup(DEFAULT_OPERATION_CLASS_MAP, { approvalExpiryMinutes: null });
    const request = await gate.propose({
      subject: flowSubject,
      operationId: 'flow.activate',
      operationClass: 'gated',
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    expect(request.expiresAt).toBe(NEVER_EXPIRES_AT);
    expect(isNeverExpiring(request.expiresAt)).toBe(true);
    expect(await gate.expireIfStale(request)).toBe(false);
  });

  it.each([
    ['nothing is stored', {}],
    ['the stored expiry fails its schema', { approvalExpiryMinutes: 'soon' }],
    ['the stored expiry is over a year', { approvalExpiryMinutes: 525_601 }],
  ])('falls back to one hour when %s', async (_name, stored) => {
    const { gate } = setup(DEFAULT_OPERATION_CLASS_MAP, stored);
    const request = await gate.propose({
      subject: flowSubject,
      operationId: 'flow.activate',
      operationClass: 'gated',
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    expect(Date.parse(request.expiresAt) - Date.parse(request.requestedAt)).toBe(60 * 60_000);
  });

  it('records approval.pending under the proposal trace', async () => {
    const { gate, recorded } = setup();
    const request = await gate.propose({
      subject: flowSubject,
      operationId: 'flow.activate',
      operationClass: 'gated',
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      type: 'approval.pending',
      source: 'approval',
      traceId: 'trace-gate',
      payload: {
        approvalId: request.id,
        operationId: 'flow.activate',
        subject: flowSubject,
        origin: agent,
        expiresAt: request.expiresAt,
      },
    });
    expect(recorded[0]?.priority).toBeUndefined();
  });

  it('marks a humanAlways proposal critical', async () => {
    const { gate, recorded } = setup();
    await gate.propose({
      subject: { kind: 'operation', operationId: 'extension.revoke' },
      operationId: 'extension.revoke',
      operationClass: 'humanAlways',
      origin: agent,
      payloadSnapshot: { extensionId: 'demo.extension' },
      traceId: 'trace-gate',
    });
    expect(recorded[0]?.priority).toBe('critical');
  });

  it('expires a stale pending proposal and records approval.expired', async () => {
    const { gate, saved, recorded } = setup();
    const stale: ApprovalRequest = {
      id: 'approval-1',
      subject: flowSubject,
      origin: agent,
      requestedAt: new Date(Date.now() - 120_000).toISOString(),
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
      status: 'pending',
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    };
    expect(await gate.expireIfStale(stale)).toBe(true);
    expect(saved.at(-1)).toMatchObject({ id: 'approval-1', status: 'expired' });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      type: 'approval.expired',
      source: 'approval',
      traceId: 'trace-gate',
      payload: {
        approvalId: 'approval-1',
        subject: flowSubject,
        origin: agent,
        payloadSnapshot: { revisionId: 'rev-2' },
      },
    });
  });

  it('leaves a fresh pending proposal alone', async () => {
    const { gate, saved, recorded } = setup();
    const fresh: ApprovalRequest = {
      id: 'approval-1',
      subject: flowSubject,
      origin: agent,
      requestedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      status: 'pending',
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    };
    expect(await gate.expireIfStale(fresh)).toBe(false);
    expect(saved).toHaveLength(0);
    expect(recorded).toHaveLength(0);
  });

  it('never re-expires a decided proposal', async () => {
    const { gate, saved, recorded } = setup();
    const decided: ApprovalRequest = {
      id: 'approval-1',
      subject: flowSubject,
      origin: agent,
      requestedAt: new Date(Date.now() - 120_000).toISOString(),
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
      status: 'approved',
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
      decidedAt: new Date().toISOString(),
      decidedBy: human,
    };
    expect(await gate.expireIfStale(decided)).toBe(false);
    expect(saved).toHaveLength(0);
    expect(recorded).toHaveLength(0);
  });
});
