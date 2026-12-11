import { randomUUID } from 'node:crypto';

import { EXTENSION_SETTINGS_SAVED } from '../../domain/FactType';
import { EXTENSION_SOURCE } from '../../domain/SourceRegistry';
import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { SettingsStorePort } from '../ports/adapters/SettingsStorePort';
import type {
  SaveExtensionSettingsInput,
  SaveExtensionSettingsPort,
  SaveExtensionSettingsResult,
} from '../ports/usecases/SaveExtensionSettingsPort';
import type { ApprovalGateService } from '../services/ApprovalGateService';
import type { EventBus } from '../services/EventBus';

export class SaveExtensionSettingsUsecase implements SaveExtensionSettingsPort {
  readonly #folder: ExtensionFolderPort;
  readonly #settings: SettingsStorePort;
  readonly #gate: ApprovalGateService;
  readonly #bus: EventBus;

  constructor(deps: {
    folder: ExtensionFolderPort;
    settings: SettingsStorePort;
    gate: ApprovalGateService;
    bus: EventBus;
  }) {
    this.#folder = deps.folder;
    this.#settings = deps.settings;
    this.#gate = deps.gate;
    this.#bus = deps.bus;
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
    // The fact names the extension only: settings may carry credentials, and the log
    // keeps whatever it is told.
    await this.#bus.emit({
      type: EXTENSION_SETTINGS_SAVED.type,
      source: EXTENSION_SOURCE,
      traceId: input.traceId ?? randomUUID(),
      payload: { extensionId: input.extensionId },
    });
    return { status: 'saved' };
  }
}
