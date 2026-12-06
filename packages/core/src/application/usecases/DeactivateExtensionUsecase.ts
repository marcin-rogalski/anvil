import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { DeactivateFlowPort } from '../ports/usecases/DeactivateFlowPort';
import type {
  DeactivateExtensionInput,
  DeactivateExtensionPort,
  DeactivateExtensionResult,
} from '../ports/usecases/DeactivateExtensionPort';

export class DeactivateExtensionUsecase implements DeactivateExtensionPort {
  readonly #folder: ExtensionFolderPort;
  readonly #deactivateFlow: DeactivateFlowPort;

  constructor(deps: { folder: ExtensionFolderPort; deactivateFlow: DeactivateFlowPort }) {
    this.#folder = deps.folder;
    this.#deactivateFlow = deps.deactivateFlow;
  }

  async deactivateExtension(input: DeactivateExtensionInput): Promise<DeactivateExtensionResult> {
    const loaded = await this.#folder.getLoaded(input.extensionId);
    if (loaded === undefined) {
      return { status: 'deactivated', wasLoaded: false };
    }
    await this.#folder.unload(input.extensionId);
    for (const flow of loaded.flows) {
      await this.#deactivateFlow.deactivateFlow({ flowId: flow.id, traceId: input.traceId });
    }
    return { status: 'deactivated', wasLoaded: true };
  }
}
