import { randomUUID } from 'node:crypto';
import { sep } from 'node:path';
import { z } from 'zod';
import type { ZodType } from 'zod';
import { ipcChannels } from '@anvil/sdk';
import type { ApprovalDto, FactDto, IpcChannelName, IpcRequest, IpcResponse } from '@anvil/sdk';
import type { CapabilityRegistryPort } from '../../application/ports/adapters/CapabilityRegistryPort';
import type { ExtensionFolderPort } from '../../application/ports/adapters/ExtensionFolderPort';
import type { FlowRevision, FlowStorePort } from '../../application/ports/adapters/FlowStorePort';
import type { ApproveExtensionPort } from '../../application/ports/usecases/ApproveExtensionPort';
import type { CancelRunPort } from '../../application/ports/usecases/CancelRunPort';
import type { DecideApprovalPort } from '../../application/ports/usecases/DecideApprovalPort';
import type { DiscoverExtensionsPort } from '../../application/ports/usecases/DiscoverExtensionsPort';
import type { GetExtensionSettingsPort } from '../../application/ports/usecases/GetExtensionSettingsPort';
import type { InvokeCapabilityPort } from '../../application/ports/usecases/InvokeCapabilityPort';
import type { ListApprovalsPort } from '../../application/ports/usecases/ListApprovalsPort';
import type { ListFactsPort } from '../../application/ports/usecases/ListFactsPort';
import type { ListFlowsPort } from '../../application/ports/usecases/ListFlowsPort';
import type { RevertToRevisionPort } from '../../application/ports/usecases/RevertToRevisionPort';
import type { RevokeExtensionPort } from '../../application/ports/usecases/RevokeExtensionPort';
import type { SaveExtensionSettingsPort } from '../../application/ports/usecases/SaveExtensionSettingsPort';
import type { SaveFlowPort } from '../../application/ports/usecases/SaveFlowPort';
import type { StartFlowRunPort } from '../../application/ports/usecases/StartFlowRunPort';
import type {
  ApprovalOrigin,
  ApprovalRequest,
  ApprovalSubject,
} from '../../domain/ApprovalRequest';
import type { Fact } from '../../domain/Fact';
import { VIEW_SOURCE } from '../../domain/SourceRegistry';
import type { EventBus } from '../../application/services/EventBus';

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
  readonly #listFacts: ListFactsPort;
  readonly #listFlows: ListFlowsPort;
  readonly #discoverExtensions: DiscoverExtensionsPort;
  readonly #approveExtension: ApproveExtensionPort;
  readonly #revokeExtension: RevokeExtensionPort;
  readonly #getExtensionSettings: GetExtensionSettingsPort;
  readonly #saveExtensionSettings: SaveExtensionSettingsPort;
  readonly #extensionFolder: ExtensionFolderPort;
  readonly #listApprovals: ListApprovalsPort;
  readonly #decideApproval: DecideApprovalPort;
  readonly #saveFlow: SaveFlowPort;
  readonly #startFlowRun: StartFlowRunPort;
  readonly #cancelRun: CancelRunPort;
  readonly #revertToRevision: RevertToRevisionPort;
  readonly #capabilityRegistry: CapabilityRegistryPort;
  readonly #flowStore: FlowStorePort;
  readonly #eventBus: EventBus;
  readonly #invokeCapability: InvokeCapabilityPort;
  readonly #config: IpcEndpointConfig;

  constructor(deps: {
    listFacts: ListFactsPort;
    listFlows: ListFlowsPort;
    discoverExtensions: DiscoverExtensionsPort;
    approveExtension: ApproveExtensionPort;
    revokeExtension: RevokeExtensionPort;
    getExtensionSettings: GetExtensionSettingsPort;
    saveExtensionSettings: SaveExtensionSettingsPort;
    extensionFolder: ExtensionFolderPort;
    listApprovals: ListApprovalsPort;
    decideApproval: DecideApprovalPort;
    saveFlow: SaveFlowPort;
    startFlowRun: StartFlowRunPort;
    cancelRun: CancelRunPort;
    revertToRevision: RevertToRevisionPort;
    capabilityRegistry: CapabilityRegistryPort;
    flowStore: FlowStorePort;
    eventBus: EventBus;
    invokeCapability: InvokeCapabilityPort;
    config: IpcEndpointConfig;
  }) {
    this.#listFacts = deps.listFacts;
    this.#listFlows = deps.listFlows;
    this.#discoverExtensions = deps.discoverExtensions;
    this.#approveExtension = deps.approveExtension;
    this.#revokeExtension = deps.revokeExtension;
    this.#getExtensionSettings = deps.getExtensionSettings;
    this.#saveExtensionSettings = deps.saveExtensionSettings;
    this.#extensionFolder = deps.extensionFolder;
    this.#listApprovals = deps.listApprovals;
    this.#decideApproval = deps.decideApproval;
    this.#saveFlow = deps.saveFlow;
    this.#startFlowRun = deps.startFlowRun;
    this.#cancelRun = deps.cancelRun;
    this.#revertToRevision = deps.revertToRevision;
    this.#capabilityRegistry = deps.capabilityRegistry;
    this.#flowStore = deps.flowStore;
    this.#eventBus = deps.eventBus;
    this.#invokeCapability = deps.invokeCapability;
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
      case 'approvals.list': {
        const result = await this.#listApprovals.listApprovals();
        return { approvals: result.approvals.map((approval) => this.#toApprovalDto(approval)) };
      }
      case 'approvals.decide': {
        const input = request as IpcRequest<'approvals.decide'>;
        const result = await this.#decideApproval.decideApproval({
          approvalId: input.approvalId,
          decision: input.decision,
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
        version: entry.version,
        views: entry.views === undefined ? undefined : [...entry.views],
      });
    }
    return listings;
  }

  #originOf(directory: string): 'first-party' | 'external' {
    const underFirstParty = this.#config.firstPartyRoots.some(
      (root) => directory === root || directory.startsWith(`${root}${sep}`),
    );
    return underFirstParty ? 'first-party' : 'external';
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
  // and the payload snapshot stays behind the bridge by design.
  #toApprovalDto(approval: ApprovalRequest): ApprovalDto {
    return {
      id: approval.id,
      subject: this.#toSubjectDto(approval.subject),
      origin: this.#toOriginDto(approval.origin),
      requestedAt: approval.requestedAt,
      expiresAt: approval.expiresAt,
      status: approval.status,
      traceId: approval.traceId,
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
