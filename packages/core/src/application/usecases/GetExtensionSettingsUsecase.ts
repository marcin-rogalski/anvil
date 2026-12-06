import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { SettingsStorePort } from '../ports/adapters/SettingsStorePort';
import type {
  GetExtensionSettingsInput,
  GetExtensionSettingsPort,
  GetExtensionSettingsResult,
} from '../ports/usecases/GetExtensionSettingsPort';

export class GetExtensionSettingsUsecase implements GetExtensionSettingsPort {
  readonly #folder: ExtensionFolderPort;
  readonly #settings: SettingsStorePort;

  constructor(deps: { folder: ExtensionFolderPort; settings: SettingsStorePort }) {
    this.#folder = deps.folder;
    this.#settings = deps.settings;
  }

  async getExtensionSettings(
    input: GetExtensionSettingsInput,
  ): Promise<GetExtensionSettingsResult> {
    const loaded = await this.#folder.getLoaded(input.extensionId);
    if (loaded === undefined) {
      return { status: 'rejected', reason: 'notLoaded' };
    }
    const stored = await this.#settings.get(input.extensionId);
    if (stored === undefined) {
      return { status: 'ok', values: undefined };
    }
    const schema = loaded.definition.settings;
    if (schema === undefined) {
      return { status: 'ok', values: stored };
    }
    const parsed = schema.safeParse(stored);
    if (!parsed.success) {
      return { status: 'rejected', reason: 'invalidSettings' };
    }
    return { status: 'ok', values: parsed.data };
  }
}
