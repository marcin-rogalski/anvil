import type { ApprovalStorePort } from '../ports/adapters/ApprovalStorePort';
import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { DeactivateExtensionPort } from '../ports/usecases/DeactivateExtensionPort';
import type {
  RevalidateExtensionInput,
  RevalidateExtensionPort,
  RevalidateExtensionResult,
} from '../ports/usecases/RevalidateExtensionPort';

export class RevalidateExtensionUsecase implements RevalidateExtensionPort {
  readonly #folder: ExtensionFolderPort;
  readonly #approvals: ApprovalStorePort;
  readonly #deactivate: DeactivateExtensionPort;

  constructor(deps: {
    folder: ExtensionFolderPort;
    approvals: ApprovalStorePort;
    deactivate: DeactivateExtensionPort;
  }) {
    this.#folder = deps.folder;
    this.#approvals = deps.approvals;
    this.#deactivate = deps.deactivate;
  }

  async revalidateExtension(input: RevalidateExtensionInput): Promise<RevalidateExtensionResult> {
    const loaded = (await this.#folder.listLoaded()).find(
      (extension) => extension.directory === input.directory,
    );
    if (loaded === undefined) {
      return { status: 'revalidated', unloaded: false };
    }
    const read = await this.#folder.read({
      extensionId: loaded.extensionId,
      directory: input.directory,
    });
    const approval = await this.#approvals.get(loaded.extensionId);
    const diverged =
      'reason' in read ||
      read.manifest === undefined ||
      approval === undefined ||
      approval.manifestHash !== read.manifestHash ||
      approval.contentHash !== read.contentHash;
    if (!diverged) {
      return { status: 'revalidated', unloaded: false };
    }
    await this.#deactivate.deactivateExtension({
      extensionId: loaded.extensionId,
      traceId: input.traceId,
    });
    return { status: 'revalidated', unloaded: true };
  }
}
