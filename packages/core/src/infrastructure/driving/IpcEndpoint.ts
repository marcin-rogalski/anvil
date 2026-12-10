import { randomUUID } from 'node:crypto';
import { sep } from 'node:path';
import { z } from 'zod';
import type { ZodType } from 'zod';
import { ipcChannels } from '@anvil/sdk';
import type {
  AppPreferencesDto,
  ApprovalDto,
  FactDto,
  IpcChannelName,
  IpcEventPayload,
  IpcRequest,
  IpcResponse,
} from '@anvil/sdk';
import type { CapabilityRegistryPort } from '../../application/ports/adapters/CapabilityRegistryPort';
import type { ExtensionFolderPort } from '../../application/ports/adapters/ExtensionFolderPort';
import type { ExtensionEnabledStorePort } from '../../application/ports/adapters/ExtensionEnabledStorePort';
import type { FlowRevision, FlowStorePort } from '../../application/ports/adapters/FlowStorePort';
import type { SystemStatusPort } from '../../application/ports/adapters/SystemStatusPort';
import type { ApproveExtensionPort } from '../../application/ports/usecases/ApproveExtensionPort';
import type { CancelRunPort } from '../../application/ports/usecases/CancelRunPort';
import type { DecideApprovalPort } from '../../application/ports/usecases/DecideApprovalPort';
import type { DiscoverExtensionsPort } from '../../application/ports/usecases/DiscoverExtensionsPort';
import type { GetAppPreferencesPort } from '../../application/ports/usecases/GetAppPreferencesPort';
import type { GetExtensionSettingsPort } from '../../application/ports/usecases/GetExtensionSettingsPort';
import type { InvokeCapabilityPort } from '../../application/ports/usecases/InvokeCapabilityPort';
import type { ListApprovalsPort } from '../../application/ports/usecases/ListApprovalsPort';
import type { ListFactsPort } from '../../application/ports/usecases/ListFactsPort';
import type { ListFlowsPort } from '../../application/ports/usecases/ListFlowsPort';
import type { RevertToRevisionPort } from '../../application/ports/usecases/RevertToRevisionPort';
import type { RevokeExtensionPort } from '../../application/ports/usecases/RevokeExtensionPort';
import type { SetExtensionEnabledPort } from '../../application/ports/usecases/SetExtensionEnabledPort';
import type { SaveAppPreferencesPort } from '../../application/ports/usecases/SaveAppPreferencesPort';
import type { SaveExtensionSettingsPort } from '../../application/ports/usecases/SaveExtensionSettingsPort';
import type { SaveFlowPort } from '../../application/ports/usecases/SaveFlowPort';
import type { StartFlowRunPort } from '../../application/ports/usecases/StartFlowRunPort';
import {
  isNeverExpiring,
  type ApprovalOrigin,
  type ApprovalRequest,
  type ApprovalSubject,
} from '../../domain/ApprovalRequest';
import {
  findAppPreferenceChangesFromApproval,
  type AppPreferences,
} from '../../domain/AppPreferences';
import type { Fact } from '../../domain/Fact';
import { VIEW_SOURCE } from '../../domain/SourceRegistry';
import type { ApprovalGateService } from '../../application/services/ApprovalGateService';
import type { EventBus } from '../../application/services/EventBus';
import type { StreamRegistry } from '../../application/services/StreamRegistry';

interface StreamForward {
  readonly iterator: AsyncIterator<string>;
  chunks: string[];
  timer: ReturnType<typeof setTimeout> | undefined;
}

export interface IpcEndpointConfig {
  /** Shipped with the app; the shell approves these at startup without a human. */
  readonly firstPartyRoots: readonly string[];
  /** Dropped in by the user; every approval here is a human decision. */
  readonly externalRoots: readonly string[];
}

type ExtensionListing = IpcResponse<'extensions.list'>['extensions'][number];
type RevisionListing = IpcResponse<'flows.listRevisions'>['revisions'][number];

/** The renderer's driving surface: one typed channel per question, validated at the edge
 * against the same contracts the client holds, over the same usecases MCP will translate. */
export class IpcEndpoint {
  // The bridge coalesces chunks on a 50 ms window: a burst becomes one event, and the view
  // may batch further per animation frame. The tail always flushes before the terminal fact.
  private static readonly flushWindowMs = 50;

  readonly #listFacts: ListFactsPort;
  readonly #listFlows: ListFlowsPort;
  readonly #discoverExtensions: DiscoverExtensionsPort;
  readonly #approveExtension: ApproveExtensionPort;
  readonly #revokeExtension: RevokeExtensionPort;
  readonly #setExtensionEnabled: SetExtensionEnabledPort;
  readonly #extensionEnabled: ExtensionEnabledStorePort;
  readonly #getExtensionSettings: GetExtensionSettingsPort;
  readonly #saveExtensionSettings: SaveExtensionSettingsPort;
  readonly #getAppPreferences: GetAppPreferencesPort;
  readonly #saveAppPreferences: SaveAppPreferencesPort;
  readonly #extensionFolder: ExtensionFolderPort;
  readonly #listApprovals: ListApprovalsPort;
  readonly #decideApproval: DecideApprovalPort;
  readonly #approvalGate: ApprovalGateService;
  readonly #saveFlow: SaveFlowPort;
  readonly #startFlowRun: StartFlowRunPort;
  readonly #cancelRun: CancelRunPort;
  readonly #revertToRevision: RevertToRevisionPort;
  readonly #capabilityRegistry: CapabilityRegistryPort;
  readonly #flowStore: FlowStorePort;
  readonly #eventBus: EventBus;
  readonly #invokeCapability: InvokeCapabilityPort;
  readonly #streams: StreamRegistry;
  readonly #onChunk: (chunk: IpcEventPayload<'streams.chunk'>) => void;
  readonly #systemStatus: SystemStatusPort;
  readonly #forwards = new Map<string, StreamForward>();
  readonly #config: IpcEndpointConfig;

  constructor(deps: {
    listFacts: ListFactsPort;
    listFlows: ListFlowsPort;
    discoverExtensions: DiscoverExtensionsPort;
    approveExtension: ApproveExtensionPort;
    revokeExtension: RevokeExtensionPort;
    setExtensionEnabled: SetExtensionEnabledPort;
    extensionEnabled: ExtensionEnabledStorePort;
    getExtensionSettings: GetExtensionSettingsPort;
    saveExtensionSettings: SaveExtensionSettingsPort;
    getAppPreferences: GetAppPreferencesPort;
    saveAppPreferences: SaveAppPreferencesPort;
    extensionFolder: ExtensionFolderPort;
    listApprovals: ListApprovalsPort;
    decideApproval: DecideApprovalPort;
    approvalGate: ApprovalGateService;
    saveFlow: SaveFlowPort;
    startFlowRun: StartFlowRunPort;
    cancelRun: CancelRunPort;
    revertToRevision: RevertToRevisionPort;
    capabilityRegistry: CapabilityRegistryPort;
    flowStore: FlowStorePort;
    eventBus: EventBus;
    invokeCapability: InvokeCapabilityPort;
    streams: StreamRegistry;
    onChunk: (chunk: IpcEventPayload<'streams.chunk'>) => void;
    systemStatus: SystemStatusPort;
    config: IpcEndpointConfig;
  }) {
    this.#listFacts = deps.listFacts;
    this.#listFlows = deps.listFlows;
    this.#discoverExtensions = deps.discoverExtensions;
    this.#approveExtension = deps.approveExtension;
    this.#revokeExtension = deps.revokeExtension;
    this.#setExtensionEnabled = deps.setExtensionEnabled;
    this.#extensionEnabled = deps.extensionEnabled;
    this.#getExtensionSettings = deps.getExtensionSettings;
    this.#saveExtensionSettings = deps.saveExtensionSettings;
    this.#getAppPreferences = deps.getAppPreferences;
    this.#saveAppPreferences = deps.saveAppPreferences;
    this.#extensionFolder = deps.extensionFolder;
    this.#listApprovals = deps.listApprovals;
    this.#decideApproval = deps.decideApproval;
    this.#approvalGate = deps.approvalGate;
    this.#saveFlow = deps.saveFlow;
    this.#startFlowRun = deps.startFlowRun;
    this.#cancelRun = deps.cancelRun;
    this.#revertToRevision = deps.revertToRevision;
    this.#capabilityRegistry = deps.capabilityRegistry;
    this.#flowStore = deps.flowStore;
    this.#eventBus = deps.eventBus;
    this.#invokeCapability = deps.invokeCapability;
    this.#streams = deps.streams;
    this.#onChunk = deps.onChunk;
    this.#systemStatus = deps.systemStatus;
    this.#config = deps.config;
  }

  async handle(channel: string, request: unknown): Promise<unknown> {
    const name = IpcEndpoint.#knownChannelOrThrow(channel);
    const contract: { request: ZodType; response: ZodType } = ipcChannels[name];
    const parsed = contract.request.safeParse(request);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => issue.message).join('; ');
      throw new Error(`ipc "${channel}": request refused: ${issues}`);
    }
    const response = await this.#dispatch(name, parsed.data);
    return contract.response.parse(response);
  }

  async #dispatch(channel: IpcChannelName, request: unknown): Promise<unknown> {
    switch (channel) {
      case 'facts.list': {
        const input = request as IpcRequest<'facts.list'>;
        const result = await this.#listFacts.listFacts(input);
        return {
          facts: result.facts.map((fact) => this.#toFactDto(fact)),
          hasMore: result.hasMore,
        };
      }
      case 'facts.record': {
        const input = request as IpcRequest<'facts.record'>;
        // Through the bus, so the fact — recorded or rejected — reaches the renderer's
        // live tail like every other; the endpoint pins the source the view writes as.
        const result = await this.#eventBus.emit({
          type: input.type,
          source: VIEW_SOURCE,
          traceId: input.traceId,
          payload: input.payload,
        });
        if (result.status === 'recorded') {
          return { status: 'recorded', fact: this.#toFactDto(result.fact) };
        }
        return {
          status: 'rejected',
          reason: result.reason,
          rejection: this.#toFactDto(result.rejection),
        };
      }
      case 'extensions.list': {
        return { extensions: await this.#listExtensions() };
      }
      case 'flows.list': {
        const result = await this.#listFlows.listFlows();
        return {
          flows: result.flows.map((flow) => ({
            flowId: flow.flowId,
            name: flow.name,
            description: flow.description,
            status: flow.status,
            triggerKind: flow.triggerKind,
            headRevisionId: flow.headRevisionId,
            activeRevisionId: flow.activeRevisionId,
          })),
        };
      }
      case 'extensions.approve': {
        const input = request as IpcRequest<'extensions.approve'>;
        const result = await this.#approveExtension.approveExtension({
          extensionId: input.extensionId,
          directory: input.directory,
          traceId: randomUUID(),
          origin: this.#originOf(input.directory),
        });
        return result.status === 'rejected'
          ? { status: 'rejected', reason: result.reason }
          : { status: 'approved' };
      }
      case 'extensions.set-enabled': {
        const input = request as IpcRequest<'extensions.set-enabled'>;
        const result = await this.#setExtensionEnabled.setExtensionEnabled({
          extensionId: input.extensionId,
          directory: input.directory,
          enabled: input.enabled,
          traceId: randomUUID(),
        });
        return result.status === 'rejected'
          ? { status: 'rejected', reason: result.reason }
          : { status: result.status, wasLoaded: result.wasLoaded };
      }
      case 'extensions.revoke': {
        const input = request as IpcRequest<'extensions.revoke'>;
        const result = await this.#revokeExtension.revokeExtension({
          extensionId: input.extensionId,
          traceId: randomUUID(),
        });
        return { status: result.status, wasLoaded: result.wasLoaded };
      }
      case 'extensions.settings.get': {
        const input = request as IpcRequest<'extensions.settings.get'>;
        const result = await this.#getExtensionSettings.getExtensionSettings({
          extensionId: input.extensionId,
        });
        if (result.status !== 'ok') {
          return { status: 'rejected', reason: result.reason };
        }
        const loaded = await this.#extensionFolder.getLoaded(input.extensionId);
        const settings = loaded?.definition.settings;
        return {
          status: 'ok',
          values: result.values,
          jsonSchema:
            settings === undefined ? undefined : z.toJSONSchema(settings, { io: 'input' }),
        };
      }
      case 'extensions.settings.save': {
        const input = request as IpcRequest<'extensions.settings.save'>;
        const result = await this.#saveExtensionSettings.saveExtensionSettings({
          extensionId: input.extensionId,
          values: input.values,
        });
        if (result.status === 'pending') {
          return {
            status: 'pending',
            approvalId: result.approvalId,
            expiresAt: result.expiresAt,
          };
        }
        if (result.status === 'rejected') {
          return { status: 'rejected', reason: result.reason };
        }
        return { status: 'saved' };
      }
      case 'preferences.get': {
        return {
          preferences: this.#toAppPreferencesDto(await this.#getAppPreferences.getAppPreferences()),
        };
      }
      case 'preferences.save': {
        const input = request as IpcRequest<'preferences.save'>;
        // The bridge is the human surface: a save here applies at once.
        const result = await this.#saveAppPreferences.saveAppPreferences({
          changes: input.changes,
          traceId: randomUUID(),
        });
        if (result.status === 'pending') {
          return {
            status: 'pending',
            approvalId: result.approvalId,
            expiresAt: result.expiresAt,
          };
        }
        if (result.status === 'rejected') {
          return { status: 'rejected', reason: result.reason };
        }
        return { status: 'saved', preferences: this.#toAppPreferencesDto(result.preferences) };
      }
      case 'system.status': {
        const status = this.#systemStatus.getSystemStatus();
        return {
          state: status.state,
          port: status.port,
          requestedPort: status.requestedPort,
          isPortOverridden: status.isPortOverridden,
          mcpAddress: status.mcpAddress,
        };
      }
      case 'flows.getRevision': {
        const input = request as IpcRequest<'flows.getRevision'>;
        const revision = await this.#flowStore.getRevision(input.revisionId);
        if (revision === undefined) {
          return { status: 'rejected', reason: 'unknownRevision' };
        }
        return {
          status: 'ok',
          revision: {
            flowId: revision.flowId,
            revisionId: revision.revisionId,
            status: revision.status,
            author: revision.author,
            createdAt: revision.createdAt,
            content: revision.content,
          },
        };
      }
      case 'flows.save': {
        const input = request as IpcRequest<'flows.save'>;
        // The bridge is the human surface: a save here lands on the active head.
        const result = await this.#saveFlow.saveFlow({
          flow: input.flow,
          author: 'human',
          traceId: randomUUID(),
        });
        if (result.status === 'rejected') {
          return { status: 'rejected', reason: result.reason };
        }
        return { status: result.status, revision: this.#toRevisionSummary(result.revision) };
      }
      case 'flows.run': {
        const input = request as IpcRequest<'flows.run'>;
        const result = await this.#startFlowRun.startFlowRun({ flowId: input.flowId });
        if (result.status === 'rejected') {
          return { status: 'rejected', reason: result.reason };
        }
        return {
          status: result.status,
          error: result.status === 'failed' ? result.error : undefined,
          runId: result.run.runId,
          traceId: result.run.traceId,
        };
      }
      case 'flows.cancel': {
        const input = request as IpcRequest<'flows.cancel'>;
        const result = await this.#cancelRun.cancelRun({
          runId: input.runId,
          reason: input.reason,
        });
        return result.status === 'rejected'
          ? { status: 'rejected', reason: result.reason }
          : { status: 'cancelled' };
      }
      case 'flows.listRevisions': {
        const input = request as IpcRequest<'flows.listRevisions'>;
        const revisions = await this.#flowStore.listRevisions(input.flowId);
        return { revisions: revisions.map((revision) => this.#toRevisionSummary(revision)) };
      }
      case 'flows.revert': {
        const input = request as IpcRequest<'flows.revert'>;
        const result = await this.#revertToRevision.revertToRevision({
          revisionId: input.revisionId,
          traceId: randomUUID(),
        });
        return result.status === 'rejected'
          ? { status: 'rejected', reason: result.reason }
          : { status: 'reverted' };
      }
      case 'capabilities.list': {
        return {
          capabilities: this.#capabilityRegistry.list().map((capability) => ({
            id: capability.descriptor.id,
            description: capability.descriptor.description,
            permissions: [...capability.descriptor.permissions],
            inputSchema: z.toJSONSchema(capability.descriptor.inputSchema),
            outputSchema: z.toJSONSchema(capability.descriptor.outputSchema),
          })),
        };
      }
      case 'capabilities.invoke': {
        const input = request as IpcRequest<'capabilities.invoke'>;
        // A direct invocation is nobody's run: the endpoint pins a fresh trace and grants
        // no permissions, the same stance the MCP surface takes.
        const result = await this.#invokeCapability.invokeCapability({
          capabilityId: input.capabilityId,
          input: input.input,
          traceId: randomUUID(),
          grantedPermissions: [],
        });
        if (result.status === 'invoked') {
          return { status: result.status, output: result.output };
        }
        if (result.status === 'rejected') {
          return { status: result.status, reason: result.reason };
        }
        return { status: result.status, error: result.error };
      }
      case 'streams.attach': {
        const input = request as IpcRequest<'streams.attach'>;
        return this.#attachStream(input.streamId, input.fromSeq);
      }
      case 'streams.detach': {
        const input = request as IpcRequest<'streams.detach'>;
        this.#stopForwarding(input.streamId);
        return { status: 'detached' };
      }
      case 'approvals.list': {
        const result = await this.#listApprovals.listApprovals();
        const approvals: ApprovalDto[] = [];
        for (const approval of result.approvals) {
          const operationClass =
            approval.subject.kind === 'operation'
              ? await this.#approvalGate.getOperationClass(approval.subject.operationId)
              : undefined;
          approvals.push(this.#toApprovalDto(approval, operationClass));
        }
        return { approvals };
      }
      case 'approvals.decide': {
        const input = request as IpcRequest<'approvals.decide'>;
        const result = await this.#decideApproval.decideApproval({
          approvalId: input.approvalId,
          decision: input.decision,
          grant: input.grant,
        });
        return result.status === 'decided'
          ? { status: 'decided' }
          : { status: 'refused', reason: result.reason };
      }
    }
  }

  async #listExtensions(): Promise<ExtensionListing[]> {
    const discovered = await this.#discoverExtensions.discoverExtensions({
      roots: [...this.#config.firstPartyRoots, ...this.#config.externalRoots],
      traceId: randomUUID(),
    });
    const listings: ExtensionListing[] = [];
    for (const entry of discovered) {
      const loaded =
        entry.status === 'approved'
          ? await this.#extensionFolder.getLoaded(entry.extensionId)
          : undefined;
      listings.push({
        extensionId: entry.extensionId,
        directory: entry.directory,
        status: entry.status,
        invalidReason: entry.invalidReason,
        loaded: loaded !== undefined,
        enabled: (await this.#extensionEnabled.get(entry.extensionId)) ?? true,
        isFirstParty: this.#isFirstParty(entry.directory),
        version: entry.version,
        views: entry.views === undefined ? undefined : [...entry.views],
        settings: entry.settings === undefined ? undefined : [...entry.settings],
      });
    }
    return listings;
  }

  #isFirstParty(directory: string): boolean {
    return this.#config.firstPartyRoots.some(
      (root) => directory === root || directory.startsWith(`${root}${sep}`),
    );
  }

  #originOf(directory: string): 'first-party' | 'external' {
    return this.#isFirstParty(directory) ? 'first-party' : 'external';
  }

  async #attachStream(streamId: string, fromSeq?: number): Promise<IpcResponse<'streams.attach'>> {
    // A terminated stream still exists — attaching replays its buffer. Only a stream the
    // registry never heard of is refused.
    if (!this.#streams.has(streamId)) {
      return { status: 'rejected', reason: 'unknownStream' };
    }
    this.#stopForwarding(streamId);
    const iterator = this.#streams.attach(streamId, { fromSeq })[Symbol.asyncIterator]();
    const forward: StreamForward = { iterator, chunks: [], timer: undefined };
    this.#forwards.set(streamId, forward);
    void this.#consumeStream(streamId, forward);
    return { status: 'attached' };
  }

  async #consumeStream(streamId: string, forward: StreamForward): Promise<void> {
    for (;;) {
      const next = await forward.iterator.next();
      if (next.done === true) {
        break;
      }
      forward.chunks.push(next.value);
      forward.timer ??= setTimeout(() => {
        this.#flushStream(streamId, forward);
      }, IpcEndpoint.flushWindowMs);
    }
    // The iterable ends at the terminal, whose fact the registry has not written yet:
    // flushing the tail here keeps chunks ahead of the outcome on the renderer.
    this.#flushStream(streamId, forward);
    this.#forwards.delete(streamId);
  }

  #flushStream(streamId: string, forward: StreamForward): void {
    if (forward.timer !== undefined) {
      clearTimeout(forward.timer);
      forward.timer = undefined;
    }
    if (!this.#forwards.has(streamId) || forward.chunks.length === 0) {
      return;
    }
    const chunks = forward.chunks;
    forward.chunks = [];
    this.#onChunk({ streamId, chunks });
  }

  #stopForwarding(streamId: string): void {
    const forward = this.#forwards.get(streamId);
    if (!forward) {
      return;
    }
    this.#forwards.delete(streamId);
    if (forward.timer !== undefined) {
      clearTimeout(forward.timer);
      forward.timer = undefined;
    }
    void forward.iterator.return?.();
  }

  // Field by field, never spread: a fact grows fields for the domain's reasons alone, and
  // a spread would carry them to the renderer with nobody choosing it.
  #toFactDto(fact: Fact): FactDto {
    return {
      id: fact.id,
      seq: fact.seq,
      time: fact.time,
      type: fact.type,
      source: fact.source,
      traceId: fact.traceId,
      spanId: fact.spanId,
      parentSpanId: fact.parentSpanId,
      priority: fact.priority,
      payload: fact.payload,
    };
  }

  // The same rule as the fact DTO: the fields are chosen here, never carried by a spread —
  // and the payload snapshot stays behind the bridge, but for a preferences proposal's changes.
  #toApprovalDto(
    approval: ApprovalRequest,
    operationClass: ApprovalDto['operationClass'],
  ): ApprovalDto {
    return {
      id: approval.id,
      subject: this.#toSubjectDto(approval.subject),
      origin: this.#toOriginDto(approval.origin),
      requestedAt: approval.requestedAt,
      expiresAt: approval.expiresAt,
      expiresNever: isNeverExpiring(approval.expiresAt),
      status: approval.status,
      traceId: approval.traceId,
      operationClass,
      ...this.#toPreferenceChangesField(approval),
    };
  }

  // The one place the snapshot crosses the bridge: a human must see the preferences they approve.
  #toPreferenceChangesField(approval: ApprovalRequest): Pick<ApprovalDto, 'preferenceChanges'> {
    const changes = findAppPreferenceChangesFromApproval(approval);
    if (changes === undefined) return {};
    return {
      preferenceChanges: {
        theme: changes.theme,
        openOnSurfaceId: changes.openOnSurfaceId,
        keepRunningWithWindowsClosed: changes.keepRunningWithWindowsClosed,
        openAtLogin: changes.openAtLogin,
        startMinimized: changes.startMinimized,
        showApprovalPrompt: changes.showApprovalPrompt,
        approvalExpiryMinutes: changes.approvalExpiryMinutes,
        alwaysApprovedOperationIds: changes.alwaysApprovedOperationIds,
        listenerPort: changes.listenerPort,
      },
    };
  }

  #toSubjectDto(subject: ApprovalSubject): ApprovalDto['subject'] {
    switch (subject.kind) {
      case 'flowRevision':
        return { kind: 'flowRevision', flowId: subject.flowId, revisionId: subject.revisionId };
      case 'settingsChange':
        return { kind: 'settingsChange', extensionId: subject.extensionId };
      case 'operation':
        return { kind: 'operation', operationId: subject.operationId };
    }
  }

  #toOriginDto(origin: ApprovalOrigin): ApprovalDto['origin'] {
    return origin.kind === 'agent' ? { kind: 'agent', agentId: origin.agentId } : { kind: 'human' };
  }

  #toAppPreferencesDto(preferences: AppPreferences): AppPreferencesDto {
    return {
      theme: preferences.theme,
      openOnSurfaceId: preferences.openOnSurfaceId,
      keepRunningWithWindowsClosed: preferences.keepRunningWithWindowsClosed,
      openAtLogin: preferences.openAtLogin,
      startMinimized: preferences.startMinimized,
      showApprovalPrompt: preferences.showApprovalPrompt,
      approvalExpiryMinutes: preferences.approvalExpiryMinutes,
      alwaysApprovedOperationIds: preferences.alwaysApprovedOperationIds,
      listenerPort: preferences.listenerPort,
    };
  }

  #toRevisionSummary(revision: FlowRevision): RevisionListing {
    return {
      revisionId: revision.revisionId,
      status: revision.status,
      author: revision.author,
      createdAt: revision.createdAt,
    };
  }

  static #knownChannelOrThrow(channel: string): IpcChannelName {
    if (!Object.hasOwn(ipcChannels, channel)) {
      throw new Error(`ipc: unknown channel "${channel}"`);
    }
    return channel as IpcChannelName;
  }
}
