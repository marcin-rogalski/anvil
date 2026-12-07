import { basename, join } from 'node:path';
import { readdir } from 'node:fs/promises';
import type { ApprovalStorePort } from '../../application/ports/adapters/ApprovalStorePort';
import type { ExtensionFolderPort } from '../../application/ports/adapters/ExtensionFolderPort';
import type {
  DiscoveredExtension,
  ExtensionDirectoryPort,
} from '../../application/ports/adapters/ExtensionDirectoryPort';

export class FilesystemExtensionDirectory implements ExtensionDirectoryPort {
  readonly #folder: ExtensionFolderPort;
  readonly #approvals: ApprovalStorePort;

  constructor(deps: { folder: ExtensionFolderPort; approvals: ApprovalStorePort }) {
    this.#folder = deps.folder;
    this.#approvals = deps.approvals;
  }

  async discover(roots: readonly string[]): Promise<DiscoveredExtension[]> {
    const found: DiscoveredExtension[] = [];
    for (const root of roots) {
      for (const directory of await this.#directoriesOf(root)) {
        found.push(await this.#classify(directory));
      }
    }
    // Directory order is not guaranteed; a stable listing keeps scans comparable.
    found.sort((left, right) => left.extensionId.localeCompare(right.extensionId));
    return found;
  }

  async #directoriesOf(root: string): Promise<string[]> {
    try {
      const entries = await readdir(root, { withFileTypes: true });
      return entries.filter((entry) => entry.isDirectory()).map((entry) => join(root, entry.name));
    } catch {
      return [];
    }
  }

  async #classify(directory: string): Promise<DiscoveredExtension> {
    const directoryName = basename(directory);
    const read = await this.#folder.read({ extensionId: directoryName, directory });
    if ('reason' in read) {
      return {
        extensionId: directoryName,
        directory,
        status: 'invalid',
        invalidReason: read.reason,
      };
    }
    if (read.manifest === undefined) {
      return {
        extensionId: directoryName,
        directory,
        status: 'invalid',
        invalidReason: 'manifestInvalid',
      };
    }
    const manifest = read.manifest;
    const extensionId = manifest.id;
    const fromManifest = {
      version: manifest.version,
      views: manifest.contributions.views,
      settings: manifest.contributions.settings,
    };
    const approval = await this.#approvals.get(extensionId);
    if (approval === undefined) {
      return { extensionId, directory, status: 'pending', ...fromManifest };
    }
    if (approval.manifestHash !== read.manifestHash || approval.contentHash !== read.contentHash) {
      return { extensionId, directory, status: 'pending', ...fromManifest };
    }
    return { extensionId, directory, status: 'approved', ...fromManifest };
  }
}
