import { randomUUID } from 'node:crypto';

import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { SettingsStorePort } from '../ports/adapters/SettingsStorePort';
import type {
  SaveExtensionSettingsInput,
  SaveExtensionSettingsPort,
  SaveExtensionSettingsResult,
} from '../ports/usecases/SaveExtensionSettingsPort';
import type { ApprovalGateService } from '../services/ApprovalGateService';

export class SaveExtensionSettingsUsecase implements SaveExtensionSettingsPort {
  readonly #folder: ExtensionFolderPort;
  readonly #settings: SettingsStorePort;
  readonly #gate: ApprovalGateService;

  constructor(deps: {
    folder: ExtensionFolderPort;
    settings: SettingsStorePort;
    gate: ApprovalGateService;
  }) {
    this.#folder = deps.folder;
    this.#settings = deps.settings;
    this.#gate = deps.gate;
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
    const validated = values as Record<string, unknown>;
    const origin = input.origin ?? { kind: 'human' };
    const decision = await this.#gate.route('extension.settings.save', origin);
    if (decision.action === 'propose') {
      const request = await this.#gate.propose({
        subject: { kind: 'settingsChange', extensionId: input.extensionId },
        operationId: 'extension.settings.save',
        operationClass: decision.operationClass,
        origin,
        payloadSnapshot: { values: validated },
        traceId: input.traceId ?? randomUUID(),
      });
      return { status: 'pending', approvalId: request.id, expiresAt: request.expiresAt };
    }
    // Settings are option bags; the store holds JSON objects.
    await this.#settings.save(input.extensionId, validated);
    return { status: 'saved' };
  }
}
