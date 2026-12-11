import type { Flow } from '@anvil/sdk';
import {
  EXTENSION_APPROVED,
  EXTENSION_LOADED,
  EXTENSION_LOAD_REJECTED,
} from '../../domain/FactType';
import { EXTENSION_SOURCE } from '../../domain/SourceRegistry';
import type { ApprovalStorePort } from '../ports/adapters/ApprovalStorePort';
import type { ExtensionEnabledStorePort } from '../ports/adapters/ExtensionEnabledStorePort';
import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { FlowAuthor } from '../ports/adapters/FlowStorePort';
import type { SaveFlowPort } from '../ports/usecases/SaveFlowPort';
import type {
  ApproveExtensionInput,
  ApproveExtensionPort,
  ApproveExtensionResult,
} from '../ports/usecases/ApproveExtensionPort';
import type { EventBus } from '../services/EventBus';

export class ApproveExtensionUsecase implements ApproveExtensionPort {
  readonly #folder: ExtensionFolderPort;
  readonly #approvals: ApprovalStorePort;
  readonly #enabled: ExtensionEnabledStorePort;
  readonly #bus: EventBus;
  readonly #saveFlow: SaveFlowPort;

  constructor(deps: {
    folder: ExtensionFolderPort;
    approvals: ApprovalStorePort;
    enabled: ExtensionEnabledStorePort;
    bus: EventBus;
    saveFlow: SaveFlowPort;
  }) {
    this.#folder = deps.folder;
    this.#approvals = deps.approvals;
    this.#enabled = deps.enabled;
    this.#bus = deps.bus;
    this.#saveFlow = deps.saveFlow;
  }

  async approveExtension(input: ApproveExtensionInput): Promise<ApproveExtensionResult> {
    const read = await this.#folder.read({
      extensionId: input.extensionId,
      directory: input.directory,
    });
    if ('reason' in read) {
      return { status: 'rejected', reason: read.reason };
    }
    if (read.manifest === undefined) {
      return { status: 'rejected', reason: 'manifestInvalid' };
    }
    const manifest = read.manifest;
    if (manifest.id !== input.extensionId) {
      return { status: 'rejected', reason: 'idMismatch' };
    }
    const approvedAt = new Date().toISOString();
    await this.#approvals.save({
      extensionId: input.extensionId,
      contentHash: read.contentHash,
      manifestHash: read.manifestHash,
      approvedAt,
    });
    await this.#bus.emit({
      type: EXTENSION_APPROVED.type,
      source: EXTENSION_SOURCE,
      traceId: input.traceId,
      payload: {
        extensionId: input.extensionId,
        contentHash: read.contentHash,
        manifestHash: read.manifestHash,
        approvedAt,
      },
    });
    // Approval is trust, not use: a switched-off extension is approved but stays unloaded.
    if (((await this.#enabled.get(input.extensionId)) ?? true) === false) {
      return { status: 'approved', load: undefined };
    }
    const load = await this.#folder.load({
      extensionId: input.extensionId,
      directory: input.directory,
    });
    if (load.status === 'loaded') {
      // Flows first: the loaded fact dispatches to them, and an extension's own load-time
      // flows must hear their own load — the directory registers declared tools from it.
      await this.#installFlows(manifest.contributions.flows ?? [], input);
      await this.#bus.emit({
        type: EXTENSION_LOADED.type,
        source: EXTENSION_SOURCE,
        traceId: input.traceId,
        payload: {
          extensionId: input.extensionId,
          capabilities: load.definition.capabilities.map((capability) => capability.descriptor.id),
          declaredTools: load.tools,
        },
      });
    } else {
      await this.#bus.emit({
        type: EXTENSION_LOAD_REJECTED.type,
        source: EXTENSION_SOURCE,
        traceId: input.traceId,
        payload: { extensionId: input.extensionId, reason: load.reason },
      });
    }
    return { status: 'approved', load };
  }

  async #installFlows(flows: readonly Flow[], input: ApproveExtensionInput): Promise<void> {
    const author: FlowAuthor = input.origin === 'first-party' ? 'human' : 'agent';
    for (const flow of flows) {
      await this.#saveFlow.saveFlow({
        flow,
        author,
        traceId: input.traceId,
        extensionId: input.extensionId,
      });
    }
  }
}
