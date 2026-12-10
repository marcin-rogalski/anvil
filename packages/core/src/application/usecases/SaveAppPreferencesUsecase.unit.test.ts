import { describe, expect, it } from 'vitest';
import type { AppPreferences } from '../../domain/AppPreferences';
import type { ApprovalOrigin, ApprovalRequest } from '../../domain/ApprovalRequest';
import type { Fact } from '../../domain/Fact';
import {
  DEFAULT_OPERATION_CLASS_MAP,
  type OperationClassMap,
} from '../../domain/OperationClassMap';
import type { AppPreferenceStorePort } from '../ports/adapters/AppPreferenceStorePort';
import type { LoginItemStorePort } from '../ports/adapters/LoginItemStorePort';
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
      storeWrites.push(changes);
      Object.assign(stored, changes);
    },
  };
  const storeWrites: Partial<AppPreferences>[] = [];
  let isOpenAtLogin = false;
  const loginItems: LoginItemStorePort = {
    async getOpenAtLogin() {
      return isOpenAtLogin;
    },
    async saveOpenAtLogin(openAtLogin) {
      isOpenAtLogin = openAtLogin;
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
  const preferences = new GetAppPreferencesUsecase({ store, loginItems });
  const gate = new ApprovalGateService({ config, requests, bus, preferenceStore: store });
  const usecase = new SaveAppPreferencesUsecase({
    store,
    loginItems,
    gate,
    bus,
    getAppPreferences: preferences,
  });
  return {
    usecase,
    stored,
    storeWrites,
    proposals,
    emitted,
    getIsOpenAtLogin: () => isOpenAtLogin,
  };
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
        openAtLogin: false,
        startMinimized: false,
        showApprovalPrompt: true,
        approvalExpiryMinutes: 60,
        alwaysApprovedOperationIds: [],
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

  it('writes open at login to the operating system and the rest to the store', async () => {
    const { usecase, stored, storeWrites, emitted, getIsOpenAtLogin } = setup();
    const result = await usecase.saveAppPreferences({
      changes: { openAtLogin: true, theme: 'light' },
      traceId: 'trace-login',
    });
    expect(getIsOpenAtLogin()).toBe(true);
    expect(stored).toEqual({ theme: 'light' });
    expect(storeWrites).toEqual([{ theme: 'light' }]);
    expect(result).toMatchObject({
      status: 'saved',
      preferences: { theme: 'light', openAtLogin: true },
    });
    expect(emitted[0]?.payload).toEqual({ changes: { openAtLogin: true, theme: 'light' } });
  });

  it('does not write the store when only open at login changes, and still announces it', async () => {
    const { usecase, storeWrites, emitted, getIsOpenAtLogin } = setup();
    await usecase.saveAppPreferences({ changes: { openAtLogin: true }, traceId: 'trace-only' });
    expect(getIsOpenAtLogin()).toBe(true);
    expect(storeWrites).toEqual([]);
    expect(emitted).toEqual([
      {
        type: 'app.preferences.changed',
        source: 'system',
        traceId: 'trace-only',
        payload: { changes: { openAtLogin: true } },
      },
    ]);
  });

  it('leaves the operating system alone when an agent proposes open at login', async () => {
    const { usecase, storeWrites, getIsOpenAtLogin } = setup();
    await usecase.saveAppPreferences({ changes: { openAtLogin: true }, origin: agent });
    expect(getIsOpenAtLogin()).toBe(false);
    expect(storeWrites).toEqual([]);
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
