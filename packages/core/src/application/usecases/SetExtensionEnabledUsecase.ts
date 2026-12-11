import { EXTENSION_DISABLED, EXTENSION_ENABLED, EXTENSION_LOADED } from '../../domain/FactType';
import { EXTENSION_SOURCE } from '../../domain/SourceRegistry';
import type { ApprovalStorePort } from '../ports/adapters/ApprovalStorePort';
import type { ExtensionEnabledStorePort } from '../ports/adapters/ExtensionEnabledStorePort';
import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { DeactivateExtensionPort } from '../ports/usecases/DeactivateExtensionPort';
import type {
  SetExtensionEnabledInput,
  SetExtensionEnabledPort,
  SetExtensionEnabledResult,
} from '../ports/usecases/SetExtensionEnabledPort';
import type { EventBus } from '../services/EventBus';

export class SetExtensionEnabledUsecase implements SetExtensionEnabledPort {
  readonly #folder: ExtensionFolderPort;
  readonly #approvals: ApprovalStorePort;
  readonly #enabled: ExtensionEnabledStorePort;
  readonly #deactivate: DeactivateExtensionPort;
  readonly #bus: EventBus;

  constructor(deps: {
    folder: ExtensionFolderPort;
    approvals: ApprovalStorePort;
    enabled: ExtensionEnabledStorePort;
    deactivate: DeactivateExtensionPort;
    bus: EventBus;
  }) {
    this.#folder = deps.folder;
    this.#approvals = deps.approvals;
    this.#enabled = deps.enabled;
    this.#deactivate = deps.deactivate;
    this.#bus = deps.bus;
  }

  async setExtensionEnabled(input: SetExtensionEnabledInput): Promise<SetExtensionEnabledResult> {
    const approval = await this.#approvals.get(input.extensionId);
    if (approval === undefined) return { status: 'rejected', reason: 'notApproved' };
    await this.#enabled.save(input.extensionId, input.enabled);
    if (!input.enabled) {
      const deactivated = await this.#deactivate.deactivateExtension({
        extensionId: input.extensionId,
        traceId: input.traceId,
      });
      await this.#bus.emit({
        type: EXTENSION_DISABLED.type,
        source: EXTENSION_SOURCE,
        traceId: input.traceId,
        payload: { extensionId: input.extensionId, wasLoaded: deactivated.wasLoaded },
      });
      return { status: 'disabled', wasLoaded: deactivated.wasLoaded };
    }
    let wasLoaded = (await this.#folder.getLoaded(input.extensionId)) !== undefined;
    if (!wasLoaded) {
      const load = await this.#folder.load({
        extensionId: input.extensionId,
        directory: input.directory,
      });
      if (load.status !== 'loaded') return { status: 'rejected', reason: load.reason };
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
      wasLoaded = true;
    }
    await this.#bus.emit({
      type: EXTENSION_ENABLED.type,
      source: EXTENSION_SOURCE,
      traceId: input.traceId,
      payload: { extensionId: input.extensionId, wasLoaded },
    });
    return { status: 'enabled', wasLoaded };
  }
}
