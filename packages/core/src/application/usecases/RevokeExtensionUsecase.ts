import { EXTENSION_REVOKED } from '../../domain/FactType';
import { EXTENSION_SOURCE } from '../../domain/SourceRegistry';
import type { ApprovalStorePort } from '../ports/adapters/ApprovalStorePort';
import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type {
  RevokeExtensionInput,
  RevokeExtensionPort,
  RevokeExtensionResult,
} from '../ports/usecases/RevokeExtensionPort';
import type { EventBus } from '../services/EventBus';

export class RevokeExtensionUsecase implements RevokeExtensionPort {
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

  async revokeExtension(input: RevokeExtensionInput): Promise<RevokeExtensionResult> {
    const wasLoaded = await this.#folder.unload(input.extensionId);
    await this.#approvals.revoke(input.extensionId);
    await this.#bus.emit({
      type: EXTENSION_REVOKED.type,
      source: EXTENSION_SOURCE,
      traceId: input.traceId,
      payload: { extensionId: input.extensionId, wasLoaded },
    });
    return { status: 'revoked', wasLoaded };
  }
}
