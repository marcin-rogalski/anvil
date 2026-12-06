import { EXTENSION_REVOKED } from '../../domain/FactType';
import { EXTENSION_SOURCE } from '../../domain/SourceRegistry';
import type { ApprovalStorePort } from '../ports/adapters/ApprovalStorePort';
import type { DeactivateExtensionPort } from '../ports/usecases/DeactivateExtensionPort';
import type {
  RevokeExtensionInput,
  RevokeExtensionPort,
  RevokeExtensionResult,
} from '../ports/usecases/RevokeExtensionPort';
import type { EventBus } from '../services/EventBus';

export class RevokeExtensionUsecase implements RevokeExtensionPort {
  readonly #deactivate: DeactivateExtensionPort;
  readonly #approvals: ApprovalStorePort;
  readonly #bus: EventBus;

  constructor(deps: {
    deactivate: DeactivateExtensionPort;
    approvals: ApprovalStorePort;
    bus: EventBus;
  }) {
    this.#deactivate = deps.deactivate;
    this.#approvals = deps.approvals;
    this.#bus = deps.bus;
  }

  async revokeExtension(input: RevokeExtensionInput): Promise<RevokeExtensionResult> {
    const deactivated = await this.#deactivate.deactivateExtension({
      extensionId: input.extensionId,
      traceId: input.traceId,
    });
    const wasLoaded = deactivated.wasLoaded;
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
