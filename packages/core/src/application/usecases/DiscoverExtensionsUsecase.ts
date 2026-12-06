import { EXTENSION_INVALID } from '../../domain/FactType';
import { EXTENSION_SOURCE } from '../../domain/SourceRegistry';
import type { ExtensionDirectoryPort } from '../ports/adapters/ExtensionDirectoryPort';
import type {
  DiscoverExtensionsInput,
  DiscoverExtensionsPort,
} from '../ports/usecases/DiscoverExtensionsPort';
import type { DiscoveredExtension } from '../ports/adapters/ExtensionDirectoryPort';
import type { EventBus } from '../services/EventBus';

export class DiscoverExtensionsUsecase implements DiscoverExtensionsPort {
  readonly #directory: ExtensionDirectoryPort;
  readonly #bus: EventBus;

  constructor(deps: { directory: ExtensionDirectoryPort; bus: EventBus }) {
    this.#directory = deps.directory;
    this.#bus = deps.bus;
  }

  async discoverExtensions(input: DiscoverExtensionsInput): Promise<DiscoveredExtension[]> {
    const found = await this.#directory.discover(input.roots);
    for (const extension of found) {
      if (extension.status === 'invalid') {
        await this.#bus.emit({
          type: EXTENSION_INVALID.type,
          source: EXTENSION_SOURCE,
          traceId: input.traceId,
          payload: { extensionId: extension.extensionId, reason: extension.invalidReason },
        });
      }
    }
    return found;
  }
}
