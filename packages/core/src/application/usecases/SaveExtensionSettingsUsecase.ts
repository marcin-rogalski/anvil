import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { SettingsStorePort } from '../ports/adapters/SettingsStorePort';
import type {
  SaveExtensionSettingsInput,
  SaveExtensionSettingsPort,
  SaveExtensionSettingsResult,
} from '../ports/usecases/SaveExtensionSettingsPort';

export class SaveExtensionSettingsUsecase implements SaveExtensionSettingsPort {
  readonly #folder: ExtensionFolderPort;
  readonly #settings: SettingsStorePort;

  constructor(deps: { folder: ExtensionFolderPort; settings: SettingsStorePort }) {
    this.#folder = deps.folder;
    this.#settings = deps.settings;
  }

  async saveExtensionSettings(
    input: SaveExtensionSettingsInput,
  ): Promise<SaveExtensionSettingsResult> {
    const loaded = await this.#folder.getLoaded(input.extensionId);
    if (loaded === undefined) {
      return { status: 'rejected', reason: 'notLoaded' };
    }
    const schema = loaded.definition.settings;
    if (schema === undefined) {
      return { status: 'rejected', reason: 'noSettingsSchema' };
    }
    const parsed = schema.safeParse(input.values);
    if (!parsed.success) {
      return { status: 'rejected', reason: 'invalidSettings' };
    }
    const values = parsed.data;
    if (typeof values !== 'object' || values === null || Array.isArray(values)) {
      return { status: 'rejected', reason: 'invalidSettings' };
    }
    // Settings are option bags; the store holds JSON objects.
    await this.#settings.save(input.extensionId, values as Record<string, unknown>);
    return { status: 'saved' };
  }
}
