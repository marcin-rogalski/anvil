import {
  EXTENSION_APPROVED,
  EXTENSION_LOADED,
  EXTENSION_LOAD_REJECTED,
} from '../../domain/FactType';
import { EXTENSION_SOURCE } from '../../domain/SourceRegistry';
import type { ApprovalStorePort } from '../ports/adapters/ApprovalStorePort';
import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type {
  ApproveExtensionInput,
  ApproveExtensionPort,
  ApproveExtensionResult,
} from '../ports/usecases/ApproveExtensionPort';
import type { EventBus } from '../services/EventBus';

export class ApproveExtensionUsecase implements ApproveExtensionPort {
  readonly #folder: ExtensionFolderPort;
  readonly #approvals: ApprovalStorePort;
  readonly #bus: EventBus;

  constructor(deps: {
    folder: ExtensionFolderPort;
    approvals: ApprovalStorePort;
    bus: EventBus;
  }) {
    this.#folder = deps.folder;
    this.#approvals = deps.approvals;
    this.#bus = deps.bus;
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
    if (read.manifest.id !== input.extensionId) {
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
    const load = await this.#folder.load({
      extensionId: input.extensionId,
      directory: input.directory,
    });
    if (load.status === 'loaded') {
      await this.#bus.emit({
        type: EXTENSION_LOADED.type,
        source: EXTENSION_SOURCE,
        traceId: input.traceId,
        payload: {
          extensionId: input.extensionId,
          capabilities: load.definition.capabilities.map((capability) => capability.descriptor.id),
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
}
