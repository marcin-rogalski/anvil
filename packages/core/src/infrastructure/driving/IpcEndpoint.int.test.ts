import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Flow, IpcEventPayload, IpcResponse, SystemStatusDto } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RecordEventInput } from '../../application/ports/usecases/RecordEventPort';
import { composedDriven } from '../../composedDriven';
import { composedUsecases } from '../../composedUsecases';
import { NEVER_EXPIRES_AT } from '../../domain/ApprovalRequest';
import { SYSTEM_PING } from '../../domain/FactType';
import { SYSTEM_SOURCE, VIEW_SOURCE } from '../../domain/SourceRegistry';
import { IpcEndpoint } from './IpcEndpoint';

const MANIFEST_NAME = 'anvil.extension.json';
const MODULE_NAME = 'index.js';

function writeExtensionFixture(directory: string): void {
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, MANIFEST_NAME),
    JSON.stringify({
      id: 'demo.extension',
      version: '1.0.0',
      api: '^1',
      contributions: {
        capabilities: ['demo.echo'],
        views: [{ id: 'demo.extension.panel', title: 'Demo panel', order: 1 }],
      },
    }),
  );
  writeFileSync(
    join(directory, MODULE_NAME),
    `import { defineCapability, defineExtension, z } from '@anvil/sdk';

const echo = defineCapability({
  id: 'demo.echo',
  description: 'Echoes its input.',
  input: z.object({ text: z.string() }),
  output: z.object({ text: z.string() }),
  run: (input) => input,
});

export default defineExtension({
  id: 'demo.extension',
  version: '1.0.0',
  api: '^1',
  settings: z.object({ baseUrl: z.string(), timeoutMs: z.number().optional() }),
  capabilities: [echo],
});
`,
  );
}

function designerFlow(flowId: string, name: string): Flow {
  return {
    id: flowId,
    name,
    trigger: { kind: 'manual' },
    nodes: [{ id: 'echo', capability: 'system.echo', params: { text: name } }],
    edges: [],
  };
}

const waitFor = async (predicate: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('the condition never came true');
};

describe('IpcEndpoint', () => {
  let directory: string;
  let driven: ReturnType<typeof composedDriven>;
  let usecases: ReturnType<typeof composedUsecases>;
  let endpoint: IpcEndpoint;
  let firstPartyRoot: string;
  let externalRoot: string;
  let chunkEvents: IpcEventPayload<'streams.chunk'>[];
  let systemStatus: SystemStatusDto;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-ipc-'));
    firstPartyRoot = join(directory, 'first-party');
    externalRoot = join(directory, 'external');
    driven = composedDriven(join(directory, 'anvil.db'));
    usecases = composedUsecases(driven);
    chunkEvents = [];
    systemStatus = {
      state: 'listening',
      port: 43117,
      requestedPort: 43117,
      isPortOverridden: false,
      mcpAddress: 'http://127.0.0.1:43117/mcp',
    };
    endpoint = new IpcEndpoint({
      listFacts: usecases.listFacts,
      listFlows: usecases.listFlows,
      discoverExtensions: usecases.discoverExtensions,
      approveExtension: usecases.approveExtension,
      revokeExtension: usecases.revokeExtension,
      setExtensionEnabled: usecases.setExtensionEnabled,
      extensionEnabled: driven.extensionEnabled,
      getExtensionSettings: usecases.getExtensionSettings,
      saveExtensionSettings: usecases.saveExtensionSettings,
      getAppPreferences: usecases.getAppPreferences,
      saveAppPreferences: usecases.saveAppPreferences,
      extensionFolder: driven.extensionFolder,
      listApprovals: usecases.listApprovals,
      decideApproval: usecases.decideApproval,
      approvalGate: usecases.approvalGate,
      saveFlow: usecases.saveFlow,
      startFlowRun: usecases.startFlowRun,
      cancelRun: usecases.cancelRun,
      revertToRevision: usecases.revertToRevision,
      capabilityRegistry: driven.capabilityRegistry,
      flowStore: driven.flowStore,
      eventBus: usecases.eventBus,
      invokeCapability: usecases.invokeCapability,
      streams: usecases.streamRegistry,
      onChunk: (chunk) => chunkEvents.push(chunk),
      systemStatus: { getSystemStatus: () => systemStatus },
      config: { firstPartyRoots: [firstPartyRoot], externalRoots: [externalRoot] },
    });
  });

  afterEach(() => {
    driven.db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const record = async (traceId: string, note: string): Promise<void> => {
    const input: RecordEventInput = {
      type: SYSTEM_PING.type,
      source: SYSTEM_SOURCE,
      traceId,
      payload: { note },
    };
    const result = await usecases.recordEvent.recordEvent(input);
    if (result.status !== 'recorded') {
      throw new Error(`expected the fact to be recorded, got "${result.reason}"`);
    }
  };

  const listFacts = async (request: unknown): Promise<IpcResponse<'facts.list'>> =>
    (await endpoint.handle('facts.list', request)) as IpcResponse<'facts.list'>;

  it('round-trips facts.list: mapped fields, filters, and a keyset page', async () => {
    await record('trace-a', 'first');
    await record('trace-b', 'second');

    const all = await listFacts({});
    expect(all.facts).toHaveLength(2);
    expect(all.hasMore).toBe(false);
    expect(all.facts[0]).toMatchObject({
      type: SYSTEM_PING.type,
      source: SYSTEM_SOURCE,
      traceId: 'trace-a',
    });
    expect(all.facts[0]?.seq).toBeGreaterThan(0);
    expect(all.facts[0]?.payload).toEqual({ note: 'first' });

    const byTrace = await listFacts({ traceId: 'trace-b' });
    expect(byTrace.facts).toHaveLength(1);
    expect(byTrace.facts[0]?.payload).toEqual({ note: 'second' });

    const page = await listFacts({ limit: 1 });
    expect(page.facts).toHaveLength(1);
    expect(page.hasMore).toBe(true);

    const last = page.facts[0];
    expect(last).toBeDefined();
    const next = await listFacts({ after: last?.seq, limit: 1 });
    expect(next.facts).toHaveLength(1);
    expect(next.facts[0]?.id).not.toBe(last?.id);
    expect(next.hasMore).toBe(false);
  });

  it('round-trips facts.record: the view source lands, the bus carries it, refusals come back', async () => {
    const seenTypes: string[] = [];
    const unsubscribe = usecases.eventBus.subscribe({}, (message) => {
      if ('fact' in message) seenTypes.push(message.fact.type);
    });
    const response = (await endpoint.handle('facts.record', {
      type: SYSTEM_PING.type,
      payload: { note: 'from the view' },
      traceId: 'trace-view',
    })) as IpcResponse<'facts.record'>;

    expect(response.status).toBe('recorded');
    expect(response.fact).toMatchObject({
      type: SYSTEM_PING.type,
      source: VIEW_SOURCE,
      traceId: 'trace-view',
      payload: { note: 'from the view' },
    });
    expect(response.fact?.seq).toBeGreaterThan(0);
    unsubscribe();
    expect(seenTypes).toContain(SYSTEM_PING.type);

    const listed = await listFacts({ traceId: 'trace-view' });
    expect(listed.facts).toHaveLength(1);
    expect(listed.facts[0]?.source).toBe(VIEW_SOURCE);

    const refusal = (await endpoint.handle('facts.record', {
      type: 'not.registered',
      payload: {},
      traceId: 'trace-view',
    })) as IpcResponse<'facts.record'>;
    expect(refusal.status).toBe('rejected');
    expect(refusal.reason).toBe('unknownType');
    expect(refusal.rejection?.type).toBe('log.typeRejected');
  });

  it('invokes a capability directly: the output crosses, an unknown id refuses', async () => {
    const response = (await endpoint.handle('capabilities.invoke', {
      capabilityId: 'system.echo',
      input: { text: 'hello' },
    })) as IpcResponse<'capabilities.invoke'>;
    expect(response).toEqual({ status: 'invoked', output: { echoed: 'hello' } });

    const unknown = (await endpoint.handle('capabilities.invoke', {
      capabilityId: 'no.such',
      input: {},
    })) as IpcResponse<'capabilities.invoke'>;
    expect(unknown).toEqual({ status: 'rejected', reason: 'unknownCapability' });
  });

  it('forwards stream chunks over the bridge and stops on detach', async () => {
    const handle = await usecases.streamRegistry.openStream({
      traceId: 'trace-bridge',
      kind: 'reply',
      openedBy: 'provider.chat',
    });
    handle.push('hello ');
    handle.push('world');

    const attached = (await endpoint.handle('streams.attach', {
      streamId: handle.streamId,
    })) as IpcResponse<'streams.attach'>;
    expect(attached).toEqual({ status: 'attached' });

    await waitFor(() => chunkEvents.flatMap((event) => event.chunks).join('') === 'hello world');
    expect(chunkEvents.flatMap((event) => event.chunks).join('')).toBe('hello world');

    const detached = (await endpoint.handle('streams.detach', {
      streamId: handle.streamId,
    })) as IpcResponse<'streams.detach'>;
    expect(detached).toEqual({ status: 'detached' });

    handle.push('after');
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(chunkEvents.flatMap((event) => event.chunks).join('')).toBe('hello world');

    await handle.close({ kind: 'completed', text: 'hello world after' });
  });

  it('refuses to attach a stream the registry never heard of', async () => {
    const result = (await endpoint.handle('streams.attach', {
      streamId: 'no-such-stream',
    })) as IpcResponse<'streams.attach'>;
    expect(result).toEqual({ status: 'rejected', reason: 'unknownStream' });
  });

  it('lists, approves and revokes a dropped-in extension over the bridge', async () => {
    expect(
      (await endpoint.handle('extensions.list', {})) as IpcResponse<'extensions.list'>,
    ).toEqual({ extensions: [] });

    const extensionDirectory = join(externalRoot, 'demo');
    writeExtensionFixture(extensionDirectory);

    const pending = (await endpoint.handle(
      'extensions.list',
      {},
    )) as IpcResponse<'extensions.list'>;
    expect(pending.extensions).toHaveLength(1);
    expect(pending.extensions[0]).toMatchObject({
      extensionId: 'demo.extension',
      status: 'pending',
      loaded: false,
      isFirstParty: false,
      version: '1.0.0',
      views: [{ id: 'demo.extension.panel', title: 'Demo panel', order: 1 }],
    });

    const approved = (await endpoint.handle('extensions.approve', {
      extensionId: 'demo.extension',
      directory: extensionDirectory,
    })) as IpcResponse<'extensions.approve'>;
    expect(approved).toEqual({ status: 'approved' });

    const loaded = (await endpoint.handle('extensions.list', {})) as IpcResponse<'extensions.list'>;
    expect(loaded.extensions[0]).toMatchObject({ status: 'approved', loaded: true });

    const revoked = (await endpoint.handle('extensions.revoke', {
      extensionId: 'demo.extension',
    })) as IpcResponse<'extensions.revoke'>;
    expect(revoked).toEqual({ status: 'revoked', wasLoaded: true });
  });

  it('switches an approved extension off and on over the bridge', async () => {
    const extensionDirectory = join(externalRoot, 'demo');
    writeExtensionFixture(extensionDirectory);
    await endpoint.handle('extensions.approve', {
      extensionId: 'demo.extension',
      directory: extensionDirectory,
    });
    const on = (await endpoint.handle('extensions.list', {})) as IpcResponse<'extensions.list'>;
    expect(on.extensions[0]).toMatchObject({ enabled: true, loaded: true });

    const disabled = (await endpoint.handle('extensions.set-enabled', {
      extensionId: 'demo.extension',
      directory: extensionDirectory,
      enabled: false,
    })) as IpcResponse<'extensions.set-enabled'>;
    expect(disabled).toEqual({ status: 'disabled', wasLoaded: true });

    const off = (await endpoint.handle('extensions.list', {})) as IpcResponse<'extensions.list'>;
    expect(off.extensions[0]).toMatchObject({ enabled: false, loaded: false });

    const enabled = (await endpoint.handle('extensions.set-enabled', {
      extensionId: 'demo.extension',
      directory: extensionDirectory,
      enabled: true,
    })) as IpcResponse<'extensions.set-enabled'>;
    expect(enabled).toEqual({ status: 'enabled', wasLoaded: true });

    const backOn = (await endpoint.handle('extensions.list', {})) as IpcResponse<'extensions.list'>;
    expect(backOn.extensions[0]).toMatchObject({ enabled: true, loaded: true });
  });

  it('rejects switching an extension that is not approved', async () => {
    const extensionDirectory = join(externalRoot, 'demo');
    writeExtensionFixture(extensionDirectory);
    const refused = (await endpoint.handle('extensions.set-enabled', {
      extensionId: 'demo.extension',
      directory: extensionDirectory,
      enabled: false,
    })) as IpcResponse<'extensions.set-enabled'>;
    expect(refused).toEqual({ status: 'rejected', reason: 'notApproved' });
  });

  it('marks an extension under a first-party root as first party', async () => {
    writeExtensionFixture(join(firstPartyRoot, 'bundled'));
    const response = (await endpoint.handle(
      'extensions.list',
      {},
    )) as IpcResponse<'extensions.list'>;
    expect(response.extensions).toHaveLength(1);
    expect(response.extensions[0]).toMatchObject({ isFirstParty: true });
  });

  it('refuses an approval whose folder does not exist', async () => {
    const refused = (await endpoint.handle('extensions.approve', {
      extensionId: 'ghost.extension',
      directory: join(externalRoot, 'ghost'),
    })) as IpcResponse<'extensions.approve'>;
    expect(refused.status).toBe('rejected');
    expect(refused.reason).toBe('unreadable');
  });

  it('round-trips the settings contract: schema, save, re-read, invalid save', async () => {
    const extensionDirectory = join(firstPartyRoot, 'demo');
    writeExtensionFixture(extensionDirectory);
    const approved = (await endpoint.handle('extensions.approve', {
      extensionId: 'demo.extension',
      directory: extensionDirectory,
    })) as IpcResponse<'extensions.approve'>;
    expect(approved.status).toBe('approved');

    const fetched = (await endpoint.handle('extensions.settings.get', {
      extensionId: 'demo.extension',
    })) as IpcResponse<'extensions.settings.get'>;
    expect(fetched.status).toBe('ok');
    const schema = fetched.jsonSchema as { type?: string; properties?: Record<string, unknown> };
    expect(schema.type).toBe('object');
    expect(schema.properties?.baseUrl).toMatchObject({ type: 'string' });

    const saved = (await endpoint.handle('extensions.settings.save', {
      extensionId: 'demo.extension',
      values: { baseUrl: 'http://localhost:9999', timeoutMs: 5000 },
    })) as IpcResponse<'extensions.settings.save'>;
    expect(saved).toEqual({ status: 'saved' });

    const refetched = (await endpoint.handle('extensions.settings.get', {
      extensionId: 'demo.extension',
    })) as IpcResponse<'extensions.settings.get'>;
    expect(refetched.values).toEqual({ baseUrl: 'http://localhost:9999', timeoutMs: 5000 });

    const invalid = (await endpoint.handle('extensions.settings.save', {
      extensionId: 'demo.extension',
      values: { baseUrl: 42 },
    })) as IpcResponse<'extensions.settings.save'>;
    expect(invalid).toEqual({ status: 'rejected', reason: 'invalidSettings' });
  });

  // The bridge is a human surface today, so a real save never comes back pending; the stub
  // pins the wire mapping for the agent origins the gate will admit.
  it('maps a pending settings save onto the wire', async () => {
    const pendingEndpoint = new IpcEndpoint({
      listFacts: usecases.listFacts,
      listFlows: usecases.listFlows,
      discoverExtensions: usecases.discoverExtensions,
      approveExtension: usecases.approveExtension,
      revokeExtension: usecases.revokeExtension,
      setExtensionEnabled: usecases.setExtensionEnabled,
      extensionEnabled: driven.extensionEnabled,
      getExtensionSettings: usecases.getExtensionSettings,
      saveExtensionSettings: {
        async saveExtensionSettings() {
          return {
            status: 'pending',
            approvalId: 'approval-1',
            expiresAt: '2026-12-06T00:00:00.000Z',
          };
        },
      },
      getAppPreferences: usecases.getAppPreferences,
      saveAppPreferences: usecases.saveAppPreferences,
      extensionFolder: driven.extensionFolder,
      listApprovals: usecases.listApprovals,
      decideApproval: usecases.decideApproval,
      approvalGate: usecases.approvalGate,
      saveFlow: usecases.saveFlow,
      startFlowRun: usecases.startFlowRun,
      cancelRun: usecases.cancelRun,
      revertToRevision: usecases.revertToRevision,
      capabilityRegistry: driven.capabilityRegistry,
      flowStore: driven.flowStore,
      eventBus: usecases.eventBus,
      invokeCapability: usecases.invokeCapability,
      streams: usecases.streamRegistry,
      onChunk: () => undefined,
      systemStatus: { getSystemStatus: () => systemStatus },
      config: { firstPartyRoots: [firstPartyRoot], externalRoots: [externalRoot] },
    });
    const response = (await pendingEndpoint.handle('extensions.settings.save', {
      extensionId: 'demo.extension',
      values: { baseUrl: 'http://localhost:9999' },
    })) as IpcResponse<'extensions.settings.save'>;
    expect(response).toEqual({
      status: 'pending',
      approvalId: 'approval-1',
      expiresAt: '2026-12-06T00:00:00.000Z',
    });
  });

  it('round-trips preferences: defaults, a save, the re-read, and the change fact', async () => {
    const defaults = (await endpoint.handle(
      'preferences.get',
      {},
    )) as IpcResponse<'preferences.get'>;
    expect(defaults).toEqual({
      preferences: {
        theme: 'dark',
        openOnSurfaceId: null,
        keepRunningWithWindowsClosed: true,
        openAtLogin: false,
        startMinimized: false,
        showApprovalPrompt: true,
        approvalExpiryMinutes: 60,
        alwaysApprovedOperationIds: [],
        listenerPort: 43117,
      },
    });

    const saved = (await endpoint.handle('preferences.save', {
      changes: { theme: 'high-contrast', approvalExpiryMinutes: null },
    })) as IpcResponse<'preferences.save'>;
    expect(saved).toEqual({
      status: 'saved',
      preferences: { ...defaults.preferences, theme: 'high-contrast', approvalExpiryMinutes: null },
    });

    const refetched = (await endpoint.handle(
      'preferences.get',
      {},
    )) as IpcResponse<'preferences.get'>;
    expect(refetched.preferences).toEqual(saved.preferences);

    const facts = await listFacts({ types: ['app.preferences.changed'] });
    expect(facts.facts).toHaveLength(1);
    expect(facts.facts[0]?.payload).toEqual({
      changes: { theme: 'high-contrast', approvalExpiryMinutes: null },
    });
  });

  it('round-trips the always-approved operations as a preference', async () => {
    const saved = (await endpoint.handle('preferences.save', {
      changes: { alwaysApprovedOperationIds: ['mcp.callTool'] },
    })) as IpcResponse<'preferences.save'>;
    expect(saved.preferences?.alwaysApprovedOperationIds).toEqual(['mcp.callTool']);
    const refetched = (await endpoint.handle(
      'preferences.get',
      {},
    )) as IpcResponse<'preferences.get'>;
    expect(refetched.preferences.alwaysApprovedOperationIds).toEqual(['mcp.callTool']);
  });

  it('answers the system status from its source, field by field', async () => {
    expect(await endpoint.handle('system.status', {})).toEqual(systemStatus);
    systemStatus = {
      state: 'stopped',
      port: null,
      requestedPort: 43117,
      isPortOverridden: true,
      mcpAddress: null,
    };
    expect(await endpoint.handle('system.status', {})).toEqual(systemStatus);
    await expect(endpoint.handle('system.status', { extra: 1 })).rejects.toThrow(/request refused/);
  });

  it('refuses invalid or empty preference changes without a throw', async () => {
    const empty = (await endpoint.handle('preferences.save', {
      changes: {},
    })) as IpcResponse<'preferences.save'>;
    expect(empty).toEqual({ status: 'rejected', reason: 'invalidPreferences' });
    await expect(
      endpoint.handle('preferences.save', { changes: { listenerPort: 0 } }),
    ).rejects.toThrow(/request refused/);
    await expect(
      endpoint.handle('preferences.save', { changes: { fontSize: 14 } }),
    ).rejects.toThrow(/request refused/);
  });

  it('maps a pending preferences save onto the wire', async () => {
    const pendingEndpoint = new IpcEndpoint({
      listFacts: usecases.listFacts,
      listFlows: usecases.listFlows,
      discoverExtensions: usecases.discoverExtensions,
      approveExtension: usecases.approveExtension,
      revokeExtension: usecases.revokeExtension,
      setExtensionEnabled: usecases.setExtensionEnabled,
      extensionEnabled: driven.extensionEnabled,
      getExtensionSettings: usecases.getExtensionSettings,
      saveExtensionSettings: usecases.saveExtensionSettings,
      getAppPreferences: usecases.getAppPreferences,
      saveAppPreferences: {
        async saveAppPreferences() {
          return {
            status: 'pending',
            approvalId: 'approval-2',
            expiresAt: '2026-12-06T00:00:00.000Z',
          };
        },
      },
      extensionFolder: driven.extensionFolder,
      listApprovals: usecases.listApprovals,
      decideApproval: usecases.decideApproval,
      approvalGate: usecases.approvalGate,
      saveFlow: usecases.saveFlow,
      startFlowRun: usecases.startFlowRun,
      cancelRun: usecases.cancelRun,
      revertToRevision: usecases.revertToRevision,
      capabilityRegistry: driven.capabilityRegistry,
      flowStore: driven.flowStore,
      eventBus: usecases.eventBus,
      invokeCapability: usecases.invokeCapability,
      streams: usecases.streamRegistry,
      onChunk: () => undefined,
      systemStatus: { getSystemStatus: () => systemStatus },
      config: { firstPartyRoots: [firstPartyRoot], externalRoots: [externalRoot] },
    });
    const response = (await pendingEndpoint.handle('preferences.save', {
      changes: { listenerPort: 8080 },
    })) as IpcResponse<'preferences.save'>;
    expect(response).toEqual({
      status: 'pending',
      approvalId: 'approval-2',
      expiresAt: '2026-12-06T00:00:00.000Z',
    });
  });

  it('refuses settings for an extension that is not loaded', async () => {
    const fetched = (await endpoint.handle('extensions.settings.get', {
      extensionId: 'demo.extension',
    })) as IpcResponse<'extensions.settings.get'>;
    expect(fetched).toEqual({ status: 'rejected', reason: 'notLoaded' });

    const saved = (await endpoint.handle('extensions.settings.save', {
      extensionId: 'demo.extension',
      values: { baseUrl: 'http://localhost:9999' },
    })) as IpcResponse<'extensions.settings.save'>;
    expect(saved).toEqual({ status: 'rejected', reason: 'notLoaded' });
  });

  it('round-trips flows.list: every head, described by its revision', async () => {
    const saved = await usecases.saveFlow.saveFlow({
      flow: {
        id: 'demo.flow',
        name: 'Demo flow',
        trigger: { kind: 'manual' },
        nodes: [],
        edges: [],
      },
      author: 'human',
      traceId: 'trace-flows',
    });
    if (saved.status !== 'saved') {
      throw new Error(`expected the save to succeed, got "${saved.status}"`);
    }

    const response = (await endpoint.handle('flows.list', {})) as IpcResponse<'flows.list'>;
    expect(response.flows).toEqual([
      {
        flowId: 'demo.flow',
        name: 'Demo flow',
        status: 'active',
        triggerKind: 'manual',
        headRevisionId: saved.revision.revisionId,
        activeRevisionId: saved.revision.revisionId,
      },
    ]);
  });

  it('marks a proposal that never expires on the wire', async () => {
    await driven.approvalRequests.save({
      id: 'approval-never',
      subject: { kind: 'operation', operationId: 'extension.revoke' },
      origin: { kind: 'agent', agentId: 'agent-x' },
      requestedAt: new Date().toISOString(),
      expiresAt: NEVER_EXPIRES_AT,
      status: 'pending',
      payloadSnapshot: { extensionId: 'demo.gone' },
      traceId: 'trace-never',
    });
    const listed = (await endpoint.handle('approvals.list', {})) as IpcResponse<'approvals.list'>;
    expect(listed.approvals[0]).toMatchObject({ id: 'approval-never', expiresNever: true });
  });

  it('shows a preferences proposal its changes, and no other approval its snapshot', async () => {
    const proposal = (id: string, operationId: string, payloadSnapshot: unknown) =>
      driven.approvalRequests.save({
        id,
        subject: { kind: 'operation', operationId },
        origin: { kind: 'agent', agentId: 'agent-x' },
        requestedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        status: 'pending',
        payloadSnapshot,
        traceId: `trace-${id}`,
      });
    await proposal('approval-prefs', 'app.preferences.save', {
      changes: { theme: 'light', approvalExpiryMinutes: null },
    });
    await proposal('approval-garbled', 'app.preferences.save', { changes: { theme: 'sepia' } });
    await proposal('approval-revoke', 'extension.revoke', { changes: { theme: 'light' } });

    const listed = (await endpoint.handle('approvals.list', {})) as IpcResponse<'approvals.list'>;
    const byId = (id: string) => listed.approvals.find((approval) => approval.id === id);
    expect(byId('approval-prefs')?.preferenceChanges).toEqual({
      theme: 'light',
      approvalExpiryMinutes: null,
    });
    expect(byId('approval-prefs')?.operationClass).toBe('gated');
    expect(byId('approval-revoke')?.operationClass).toBe('humanAlways');
    expect(byId('approval-garbled')).not.toHaveProperty('preferenceChanges');
    expect(byId('approval-revoke')).not.toHaveProperty('preferenceChanges');
  });

  it('round-trips a pending proposal over the bridge: list, decide, decide again', async () => {
    await driven.approvalRequests.save({
      id: 'approval-1',
      subject: { kind: 'operation', operationId: 'extension.revoke' },
      origin: { kind: 'agent', agentId: 'agent-x' },
      requestedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      status: 'pending',
      payloadSnapshot: { extensionId: 'demo.gone' },
      traceId: 'trace-bridge',
    });

    const listed = (await endpoint.handle('approvals.list', {})) as IpcResponse<'approvals.list'>;
    expect(listed.approvals).toHaveLength(1);
    expect(listed.approvals[0]).toEqual({
      id: 'approval-1',
      subject: { kind: 'operation', operationId: 'extension.revoke' },
      origin: { kind: 'agent', agentId: 'agent-x' },
      requestedAt: expect.any(String),
      expiresAt: expect.any(String),
      expiresNever: false,
      status: 'pending',
      traceId: 'trace-bridge',
      operationClass: 'humanAlways',
    });

    const decided = (await endpoint.handle('approvals.decide', {
      approvalId: 'approval-1',
      decision: 'approve',
    })) as IpcResponse<'approvals.decide'>;
    expect(decided).toEqual({ status: 'decided' });

    const after = (await endpoint.handle('approvals.list', {})) as IpcResponse<'approvals.list'>;
    expect(after.approvals).toHaveLength(0);

    const again = (await endpoint.handle('approvals.decide', {
      approvalId: 'approval-1',
      decision: 'approve',
    })) as IpcResponse<'approvals.decide'>;
    expect(again).toEqual({ status: 'refused', reason: 'alreadyDecided' });
  });

  it('refuses to decide an unknown approval', async () => {
    const refused = (await endpoint.handle('approvals.decide', {
      approvalId: 'ghost',
      decision: 'reject',
    })) as IpcResponse<'approvals.decide'>;
    expect(refused).toEqual({ status: 'refused', reason: 'unknownApproval' });
  });

  it('serves a revision for the diff view', async () => {
    const saved = await usecases.saveFlow.saveFlow({
      flow: {
        id: 'demo.flow',
        name: 'Demo flow',
        trigger: { kind: 'manual' },
        nodes: [],
        edges: [],
      },
      author: 'human',
      traceId: 'trace-revision',
    });
    if (saved.status !== 'saved') {
      throw new Error(`expected the save to succeed, got "${saved.status}"`);
    }
    const fetched = (await endpoint.handle('flows.getRevision', {
      revisionId: saved.revision.revisionId,
    })) as IpcResponse<'flows.getRevision'>;
    expect(fetched.status).toBe('ok');
    expect(fetched.revision).toMatchObject({
      flowId: 'demo.flow',
      revisionId: saved.revision.revisionId,
      status: 'active',
      author: 'human',
      content: { id: 'demo.flow', name: 'Demo flow' },
    });

    const unknown = (await endpoint.handle('flows.getRevision', {
      revisionId: 'rev-ghost',
    })) as IpcResponse<'flows.getRevision'>;
    expect(unknown).toEqual({ status: 'rejected', reason: 'unknownRevision' });
  });

  it('lists the registry with its schemas serialised for the forms', async () => {
    const listed = (await endpoint.handle(
      'capabilities.list',
      {},
    )) as IpcResponse<'capabilities.list'>;
    const echo = listed.capabilities.find((capability) => capability.id === 'system.echo');
    expect(echo?.description.length).toBeGreaterThan(0);
    expect(echo?.permissions).toEqual([]);
    expect(echo?.inputSchema).toMatchObject({ type: 'object' });
    expect(echo?.outputSchema).toMatchObject({ type: 'object' });
  });

  it('saves to the active head, runs the flow, and reads the revision history', async () => {
    const flow: Flow = designerFlow('designer.hello', 'Hello');
    const saved = (await endpoint.handle('flows.save', { flow })) as IpcResponse<'flows.save'>;
    expect(saved.status).toBe('saved');
    expect(saved.revision).toMatchObject({ status: 'active', author: 'human' });

    const ran = (await endpoint.handle('flows.run', {
      flowId: 'designer.hello',
    })) as IpcResponse<'flows.run'>;
    expect(ran.status).toBe('completed');
    expect(typeof ran.runId).toBe('string');
    expect(typeof ran.traceId).toBe('string');

    const history = (await endpoint.handle('flows.listRevisions', {
      flowId: 'designer.hello',
    })) as IpcResponse<'flows.listRevisions'>;
    expect(history.revisions).toEqual([
      expect.objectContaining({
        revisionId: saved.revision?.revisionId,
        status: 'active',
        author: 'human',
      }),
    ]);
  });

  it('refuses a save whose edge types clash, naming both nodes', async () => {
    const flow: Flow = {
      id: 'designer.clash',
      name: 'Clash',
      trigger: { kind: 'manual' },
      nodes: [
        { id: 'echo', capability: 'system.echo', params: { text: 'x' } },
        { id: 'again', capability: 'system.echo' },
      ],
      edges: [{ from: { node: 'echo' }, to: { node: 'again', input: 'text' } }],
    };
    const saved = (await endpoint.handle('flows.save', { flow })) as IpcResponse<'flows.save'>;
    expect(saved.status).toBe('rejected');
    expect(saved.reason).toContain('delivers object');
  });

  it('reverts the head to an older revision', async () => {
    const first = (await endpoint.handle('flows.save', {
      flow: designerFlow('designer.revert', 'First'),
    })) as IpcResponse<'flows.save'>;
    const second = (await endpoint.handle('flows.save', {
      flow: designerFlow('designer.revert', 'Second'),
    })) as IpcResponse<'flows.save'>;
    expect(second.status).toBe('saved');

    const reverted = (await endpoint.handle('flows.revert', {
      revisionId: first.revision?.revisionId,
    })) as IpcResponse<'flows.revert'>;
    expect(reverted.status).toBe('reverted');

    const listed = (await endpoint.handle('flows.list', {})) as IpcResponse<'flows.list'>;
    expect(listed.flows).toContainEqual(
      expect.objectContaining({
        flowId: 'designer.revert',
        activeRevisionId: first.revision?.revisionId,
      }),
    );
  });

  it('refuses to cancel an unknown run', async () => {
    const cancelled = (await endpoint.handle('flows.cancel', {
      runId: 'ghost',
      reason: 'stop',
    })) as IpcResponse<'flows.cancel'>;
    expect(cancelled).toEqual({ status: 'rejected', reason: 'unknownRun' });
  });

  it('refuses unknown channels and malformed requests', async () => {
    await expect(endpoint.handle('facts.nope', {})).rejects.toThrow(/unknown channel/);
    await expect(endpoint.handle('facts.list', { limit: -1 })).rejects.toThrow(/request refused/);
    await expect(endpoint.handle('facts.list', { surprise: true })).rejects.toThrow(
      /request refused/,
    );
  });
});
