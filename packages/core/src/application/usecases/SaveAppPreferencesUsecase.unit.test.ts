import { describe, expect, it } from 'vitest';
import type { AppPreferences } from '../../domain/AppPreferences';
import type { ApprovalOrigin, ApprovalRequest } from '../../domain/ApprovalRequest';
import type { Fact } from '../../domain/Fact';
import {
  DEFAULT_OPERATION_CLASS_MAP,
  type OperationClassMap,
} from '../../domain/OperationClassMap';
import type { AppPreferenceStorePort } from '../ports/adapters/AppPreferenceStorePort';
import type { ApprovalConfigPort } from '../ports/adapters/ApprovalConfigPort';
import type { ApprovalRequestStorePort } from '../ports/adapters/ApprovalRequestStorePort';
import type { RecordEventInput, RecordEventPort } from '../ports/usecases/RecordEventPort';
import { ApprovalGateService } from '../services/ApprovalGateService';
import { EventBus } from '../services/EventBus';
import { GetAppPreferencesUsecase } from './GetAppPreferencesUsecase';
import { SaveAppPreferencesUsecase } from './SaveAppPreferencesUsecase';

const agent: ApprovalOrigin = { kind: 'agent', agentId: 'agent-x' };

function setup() {
  const stored: Record<string, unknown> = {};
  const store: AppPreferenceStorePort = {
    async get() {
      return { ...stored };
    },
    async save(changes: Partial<AppPreferences>) {
      Object.assign(stored, changes);
    },
  };
  const proposals: ApprovalRequest[] = [];
  const requests: ApprovalRequestStorePort = {
    async save(request) {
      proposals.push(request);
    },
    async find(approvalId) {
      return proposals.filter((request) => request.id === approvalId).at(-1);
    },
    async listPending() {
      return proposals.filter((request) => request.status === 'pending');
    },
  };
  const config: ApprovalConfigPort = {
    async getOperationClasses(): Promise<OperationClassMap> {
      return DEFAULT_OPERATION_CLASS_MAP;
    },
    async saveOperationClasses() {},
  };
  const emitted: RecordEventInput[] = [];
  const recordEvent: RecordEventPort = {
    async recordEvent(input: RecordEventInput): Promise<{ status: 'recorded'; fact: Fact }> {
      emitted.push(input);
      return {
        status: 'recorded',
        fact: {
          id: `fact-${emitted.length}`,
          seq: emitted.length,
          time: input.time ?? '2026-12-07T10:00:00.000Z',
          type: input.type,
          source: input.source,
          traceId: input.traceId,
          priority: input.priority,
          payload: input.payload,
        },
      };
    },
  };
  const bus = new EventBus(recordEvent);
  const preferences = new GetAppPreferencesUsecase({ store });
  const gate = new ApprovalGateService({ config, requests, bus, preferences });
  const usecase = new SaveAppPreferencesUsecase({
    store,
    gate,
    bus,
    getAppPreferences: new GetAppPreferencesUsecase({ store }),
  });
  return { usecase, stored, proposals, emitted };
}

describe('SaveAppPreferencesUsecase', () => {
  it('stores a human save, announces it as a fact and answers the merged preferences', async () => {
    const { usecase, stored, emitted, proposals } = setup();
    const result = await usecase.saveAppPreferences({
      changes: { theme: 'light', listenerPort: 8080 },
      traceId: 'trace-1',
    });
    expect(result).toEqual({
      status: 'saved',
      preferences: {
        theme: 'light',
        openOnSurfaceId: null,
        keepRunningWithWindowsClosed: true,
        showApprovalPrompt: true,
        approvalExpiryMinutes: 60,
        listenerPort: 8080,
      },
    });
    expect(stored).toEqual({ theme: 'light', listenerPort: 8080 });
    expect(emitted).toEqual([
      {
        type: 'app.preferences.changed',
        source: 'system',
        traceId: 'trace-1',
        payload: { changes: { theme: 'light', listenerPort: 8080 } },
      },
    ]);
    expect(proposals).toHaveLength(0);
  });

  it('turns an agent save into a pending proposal and stores nothing', async () => {
    const { usecase, stored, emitted, proposals } = setup();
    const result = await usecase.saveAppPreferences({
      changes: { approvalExpiryMinutes: null },
      origin: agent,
      traceId: 'trace-2',
    });
    if (result.status !== 'pending') {
      throw new Error(`expected a pending proposal, got "${result.status}"`);
    }
    expect(stored).toEqual({});
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      id: result.approvalId,
      status: 'pending',
      subject: { kind: 'operation', operationId: 'app.preferences.save' },
      origin: agent,
      payloadSnapshot: { changes: { approvalExpiryMinutes: null } },
      traceId: 'trace-2',
    });
    expect(emitted.map((input) => input.type)).toEqual(['approval.pending']);
  });

  it.each([
    ['an unknown field', { fontSize: 14 }],
    ['a value outside its schema', { listenerPort: 70000 }],
    ['a non-integer expiry', { approvalExpiryMinutes: 1.5 }],
    ['a body that is not an object', 'dark'],
  ])('rejects %s and saves nothing', async (_name, changes) => {
    const { usecase, stored, emitted } = setup();
    expect(await usecase.saveAppPreferences({ changes })).toEqual({
      status: 'rejected',
      reason: 'invalidPreferences',
    });
    expect(stored).toEqual({});
    expect(emitted).toHaveLength(0);
  });

  it('rejects empty changes', async () => {
    const { usecase, stored, emitted } = setup();
    expect(await usecase.saveAppPreferences({ changes: {} })).toEqual({
      status: 'rejected',
      reason: 'invalidPreferences',
    });
    expect(stored).toEqual({});
    expect(emitted).toHaveLength(0);
  });
});
