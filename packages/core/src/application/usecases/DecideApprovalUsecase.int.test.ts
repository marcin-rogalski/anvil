import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ApprovalOrigin,
  ApprovalRequest,
  ApprovalSubject,
} from '../../domain/ApprovalRequest';
import { DEFAULT_APP_PREFERENCES } from '../../domain/AppPreferences';
import { composedDriven } from '../../composedDriven';
import type { GetAppPreferencesPort } from '../ports/usecases/GetAppPreferencesPort';
import type { FlowRevision } from '../ports/adapters/FlowStorePort';
import type {
  ActivateRevisionInput,
  ActivateRevisionPort,
} from '../ports/usecases/ActivateRevisionPort';
import type {
  SaveExtensionSettingsInput,
  SaveExtensionSettingsPort,
} from '../ports/usecases/SaveExtensionSettingsPort';
import type {
  SaveAppPreferencesInput,
  SaveAppPreferencesPort,
} from '../ports/usecases/SaveAppPreferencesPort';
import type {
  RevokeExtensionInput,
  RevokeExtensionPort,
} from '../ports/usecases/RevokeExtensionPort';
import { ApprovalGateService } from '../services/ApprovalGateService';
import { EventBus } from '../services/EventBus';
import { DecideApprovalUsecase } from './DecideApprovalUsecase';
import { RecordEventUsecase } from './RecordEventUsecase';

const agent: ApprovalOrigin = { kind: 'agent', agentId: 'agent-x' };

function revisionOf(revisionId: string): FlowRevision {
  return {
    revisionId,
    flowId: 'gate.flow',
    content: {
      id: 'gate.flow',
      name: 'Gate flow',
      trigger: { kind: 'manual' },
      nodes: [],
      edges: [],
    },
    status: 'active',
    author: 'agent',
    createdAt: new Date().toISOString(),
  };
}

describe('DecideApprovalUsecase', () => {
  let directory: string;
  let driven: ReturnType<typeof composedDriven>;
  let gate: ApprovalGateService;
  let decide: DecideApprovalUsecase;
  let activated: ActivateRevisionInput[];
  let settingsCalls: SaveExtensionSettingsInput[];
  let revoked: RevokeExtensionInput[];
  let preferenceCalls: SaveAppPreferencesInput[];
  let alwaysApprovedIds: string[];

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-decide-'));
    driven = composedDriven(join(directory, 'anvil.db'));
    const recordEvent = new RecordEventUsecase({
      eventLog: driven.eventLog,
      typeRegistry: driven.typeRegistry,
      sourceRegistry: driven.sourceRegistry,
    });
    const bus = new EventBus(recordEvent);
    gate = new ApprovalGateService({
      config: driven.approvalConfig,
      requests: driven.approvalRequests,
      bus,
      preferenceStore: driven.appPreferences,
    });
    activated = [];
    settingsCalls = [];
    revoked = [];
    preferenceCalls = [];
    alwaysApprovedIds = [];
    const getAppPreferences: GetAppPreferencesPort = {
      async getAppPreferences() {
        return { ...DEFAULT_APP_PREFERENCES, alwaysApprovedOperationIds: alwaysApprovedIds };
      },
    };
    const activateRevision: ActivateRevisionPort = {
      async activateRevision(input) {
        activated.push(input);
        return {
          status: 'activated',
          revision: revisionOf(input.revisionId),
          head: { flowId: 'gate.flow', revisionId: input.revisionId, status: 'active' },
        };
      },
    };
    const saveExtensionSettings: SaveExtensionSettingsPort = {
      async saveExtensionSettings(input) {
        settingsCalls.push(input);
        return { status: 'saved' };
      },
    };
    const saveAppPreferences: SaveAppPreferencesPort = {
      async saveAppPreferences(input) {
        preferenceCalls.push(input);
        return { status: 'rejected', reason: 'invalidPreferences' };
      },
    };
    const revokeExtension: RevokeExtensionPort = {
      async revokeExtension(input) {
        revoked.push(input);
        return { status: 'revoked', wasLoaded: true };
      },
    };
    decide = new DecideApprovalUsecase({
      gate,
      requests: driven.approvalRequests,
      bus,
      activateRevision,
      saveExtensionSettings,
      saveAppPreferences,
      revokeExtension,
      config: driven.approvalConfig,
      getAppPreferences,
    });
  });

  afterEach(() => {
    driven.db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  let nextId = 0;
  const seed = async (input: {
    subject: ApprovalSubject;
    origin: ApprovalOrigin;
    payloadSnapshot: unknown;
    traceId: string;
    expiresAt?: string;
    status?: ApprovalRequest['status'];
  }): Promise<ApprovalRequest> => {
    nextId += 1;
    const request: ApprovalRequest = {
      id: `approval-${nextId}`,
      subject: input.subject,
      origin: input.origin,
      requestedAt: new Date().toISOString(),
      expiresAt: input.expiresAt ?? new Date(Date.now() + 3_600_000).toISOString(),
      status: input.status ?? 'pending',
      payloadSnapshot: input.payloadSnapshot,
      traceId: input.traceId,
    };
    await driven.approvalRequests.save(request);
    return request;
  };

  const flowRevision = (revisionId = 'rev-2'): ApprovalSubject => ({
    kind: 'flowRevision',
    flowId: 'gate.flow',
    revisionId,
  });

  it('refuses an unknown approval', async () => {
    expect(await decide.decideApproval({ approvalId: 'ghost', decision: 'approve' })).toEqual({
      status: 'refused',
      reason: 'unknownApproval',
    });
  });

  it('refuses a second decision on an already-decided request', async () => {
    const request = await seed({
      subject: flowRevision(),
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    await driven.approvalRequests.save({ ...request, status: 'approved' });
    expect(await decide.decideApproval({ approvalId: request.id, decision: 'approve' })).toEqual({
      status: 'refused',
      reason: 'alreadyDecided',
    });
    expect(activated).toHaveLength(0);
    expect(await driven.eventLog.query({ types: ['approval.approved'] })).toHaveLength(0);
  });

  it('expires a stale request instead of deciding it', async () => {
    const request = await seed({
      subject: flowRevision(),
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(await decide.decideApproval({ approvalId: request.id, decision: 'approve' })).toEqual({
      status: 'refused',
      reason: 'expired',
    });
    expect((await driven.approvalRequests.find(request.id))?.status).toBe('expired');
    expect(
      await driven.eventLog.query({ types: ['approval.expired'], traceId: 'trace-gate' }),
    ).toHaveLength(1);
    expect(activated).toHaveLength(0);
  });

  it('rejects without executing and records the decision under the proposal trace', async () => {
    const request = await seed({
      subject: flowRevision(),
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    const result = await decide.decideApproval({ approvalId: request.id, decision: 'reject' });
    expect(result.status).toBe('decided');
    if (result.status !== 'decided') {
      throw new Error('expected a decision');
    }
    expect(result.approval).toMatchObject({
      status: 'rejected',
      decidedBy: { kind: 'human' },
    });
    expect((await driven.approvalRequests.find(request.id))?.status).toBe('rejected');
    expect(activated).toHaveLength(0);
    const [fact] = await driven.eventLog.query({
      types: ['approval.rejected'],
      traceId: 'trace-gate',
    });
    expect(fact?.payload).toMatchObject({
      approvalId: request.id,
      operationId: 'flow.activate',
      subject: flowRevision(),
      origin: agent,
      decidedBy: { kind: 'human' },
      payloadSnapshot: { revisionId: 'rev-2' },
    });
  });

  it('approves by activating the revision under the proposal trace', async () => {
    const request = await seed({
      subject: flowRevision(),
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    const result = await decide.decideApproval({ approvalId: request.id, decision: 'approve' });
    expect(result.status).toBe('decided');
    expect(activated).toEqual([
      { revisionId: 'rev-2', traceId: 'trace-gate', origin: { kind: 'human' } },
    ]);
    expect((await driven.approvalRequests.find(request.id))?.status).toBe('approved');
    const [fact] = await driven.eventLog.query({
      types: ['approval.approved'],
      traceId: 'trace-gate',
    });
    expect(fact?.payload).toMatchObject({
      approvalId: request.id,
      decidedBy: { kind: 'human' },
      payloadSnapshot: { revisionId: 'rev-2' },
    });
  });

  it('executes the frozen action under human authority when an agent decided', async () => {
    const request = await seed({
      subject: flowRevision(),
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    const result = await decide.decideApproval({
      approvalId: request.id,
      decision: 'approve',
      decidedBy: { kind: 'agent', agentId: 'decer' },
    });
    expect(result.status).toBe('decided');
    if (result.status !== 'decided') {
      throw new Error('expected a decision');
    }
    expect(result.approval.decidedBy).toEqual({ kind: 'agent', agentId: 'decer' });
    // The decision IS the routing: re-routing under the decider's origin would make the
    // gate propose again, and the approval would never reach the action it approved.
    expect(activated).toEqual([
      { revisionId: 'rev-2', traceId: 'trace-gate', origin: { kind: 'human' } },
    ]);
  });

  it('approves a settings change by saving the frozen values', async () => {
    const request = await seed({
      subject: { kind: 'settingsChange', extensionId: 'demo.extension' },
      origin: agent,
      payloadSnapshot: { values: { baseUrl: 'http://localhost:9' } },
      traceId: 'trace-gate',
    });
    const result = await decide.decideApproval({ approvalId: request.id, decision: 'approve' });
    expect(result.status).toBe('decided');
    expect(settingsCalls).toEqual([
      {
        extensionId: 'demo.extension',
        values: { baseUrl: 'http://localhost:9' },
        origin: { kind: 'human' },
      },
    ]);
  });

  it('approves an app-preferences change by saving the frozen changes as a human', async () => {
    const request = await seed({
      subject: { kind: 'operation', operationId: 'app.preferences.save' },
      origin: agent,
      payloadSnapshot: { changes: { theme: 'light' } },
      traceId: 'trace-gate',
    });
    const result = await decide.decideApproval({ approvalId: request.id, decision: 'approve' });
    expect(result.status).toBe('decided');
    expect(preferenceCalls).toEqual([
      { changes: { theme: 'light' }, origin: { kind: 'human' }, traceId: 'trace-gate' },
    ]);
  });

  it('approves a revoke operation by revoking the snapshotted extension', async () => {
    const request = await seed({
      subject: { kind: 'operation', operationId: 'extension.revoke' },
      origin: agent,
      payloadSnapshot: { extensionId: 'demo.extension' },
      traceId: 'trace-gate',
    });
    const result = await decide.decideApproval({ approvalId: request.id, decision: 'approve' });
    expect(result.status).toBe('decided');
    expect(revoked).toEqual([{ extensionId: 'demo.extension', traceId: 'trace-gate' }]);
  });

  it('approves a class-map change by writing the configuration', async () => {
    const request = await seed({
      subject: { kind: 'operation', operationId: 'approval.classMap.set' },
      origin: agent,
      payloadSnapshot: { 'flow.activate': 'free' },
      traceId: 'trace-gate',
    });
    const result = await decide.decideApproval({ approvalId: request.id, decision: 'approve' });
    expect(result.status).toBe('decided');
    const classes = await driven.approvalConfig.getOperationClasses();
    expect(classes['flow.activate']).toBe('free');
  });

  it('skips execution for an operation it does not know', async () => {
    const request = await seed({
      subject: { kind: 'operation', operationId: 'mystery.operation' },
      origin: agent,
      payloadSnapshot: {},
      traceId: 'trace-gate',
    });
    const result = await decide.decideApproval({ approvalId: request.id, decision: 'approve' });
    expect(result.status).toBe('decided');
    expect(activated).toHaveLength(0);
    expect(settingsCalls).toHaveLength(0);
    expect(revoked).toHaveLength(0);
    expect(preferenceCalls).toHaveLength(0);
  });

  it('grants an operation for the session on an approved operation', async () => {
    const request = await seed({
      subject: { kind: 'operation', operationId: 'extension.settings.save' },
      origin: agent,
      payloadSnapshot: {},
      traceId: 'trace-gate',
    });
    await decide.decideApproval({ approvalId: request.id, decision: 'approve', grant: 'session' });
    expect(await gate.route('extension.settings.save', agent)).toEqual({ action: 'execute' });
    expect(preferenceCalls).toHaveLength(0);
  });

  it('saves an always grant as an app preference append under the decision', async () => {
    alwaysApprovedIds.push('other.operation');
    const request = await seed({
      subject: { kind: 'operation', operationId: 'extension.settings.save' },
      origin: agent,
      payloadSnapshot: {},
      traceId: 'trace-gate',
    });
    await decide.decideApproval({ approvalId: request.id, decision: 'approve', grant: 'always' });
    expect(preferenceCalls).toEqual([
      {
        changes: { alwaysApprovedOperationIds: ['other.operation', 'extension.settings.save'] },
        origin: { kind: 'human' },
        traceId: 'trace-gate',
      },
    ]);
  });

  it('skips an always grant the preferences already hold', async () => {
    alwaysApprovedIds.push('extension.settings.save');
    const request = await seed({
      subject: { kind: 'operation', operationId: 'extension.settings.save' },
      origin: agent,
      payloadSnapshot: {},
      traceId: 'trace-gate',
    });
    await decide.decideApproval({ approvalId: request.id, decision: 'approve', grant: 'always' });
    expect(preferenceCalls).toHaveLength(0);
  });

  it('attaches no grant to a decision whose subject is not an operation', async () => {
    const request = await seed({
      subject: flowRevision(),
      origin: agent,
      payloadSnapshot: { revisionId: 'rev-2' },
      traceId: 'trace-gate',
    });
    await decide.decideApproval({ approvalId: request.id, decision: 'approve', grant: 'always' });
    expect(preferenceCalls).toHaveLength(0);
    expect(await gate.route('flow.activate', agent)).toEqual({
      action: 'propose',
      operationClass: 'gated',
    });
  });
});
