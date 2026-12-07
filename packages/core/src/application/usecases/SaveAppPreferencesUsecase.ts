import { randomUUID } from 'node:crypto';

import { appPreferenceChangesSchema, type AppPreferences } from '../../domain/AppPreferences';
import { APP_PREFERENCES_CHANGED } from '../../domain/FactType';
import { SYSTEM_SOURCE } from '../../domain/SourceRegistry';
import type { AppPreferenceStorePort } from '../ports/adapters/AppPreferenceStorePort';
import type { LoginItemStorePort } from '../ports/adapters/LoginItemStorePort';
import type { GetAppPreferencesPort } from '../ports/usecases/GetAppPreferencesPort';
import type {
  SaveAppPreferencesInput,
  SaveAppPreferencesPort,
  SaveAppPreferencesResult,
} from '../ports/usecases/SaveAppPreferencesPort';
import type { ApprovalGateService } from '../services/ApprovalGateService';
import type { EventBus } from '../services/EventBus';

const OPERATION_ID = 'app.preferences.save';

export class SaveAppPreferencesUsecase implements SaveAppPreferencesPort {
  readonly #store: AppPreferenceStorePort;
  readonly #loginItems: LoginItemStorePort;
  readonly #gate: ApprovalGateService;
  readonly #bus: EventBus;
  readonly #getAppPreferences: GetAppPreferencesPort;

  constructor(deps: {
    store: AppPreferenceStorePort;
    loginItems: LoginItemStorePort;
    gate: ApprovalGateService;
    bus: EventBus;
    getAppPreferences: GetAppPreferencesPort;
  }) {
    this.#store = deps.store;
    this.#loginItems = deps.loginItems;
    this.#gate = deps.gate;
    this.#bus = deps.bus;
    this.#getAppPreferences = deps.getAppPreferences;
  }

  async saveAppPreferences(input: SaveAppPreferencesInput): Promise<SaveAppPreferencesResult> {
    const parsed = appPreferenceChangesSchema.safeParse(input.changes);
    if (!parsed.success) {
      return { status: 'rejected', reason: 'invalidPreferences' };
    }
    const changes = Object.fromEntries(
      Object.entries(parsed.data).filter(([, value]) => value !== undefined),
    ) as Partial<AppPreferences>;
    if (Object.keys(changes).length === 0) {
      return { status: 'rejected', reason: 'invalidPreferences' };
    }
    const origin = input.origin ?? { kind: 'human' };
    const traceId = input.traceId ?? randomUUID();
    const decision = await this.#gate.route(OPERATION_ID, origin);
    if (decision.action === 'propose') {
      const request = await this.#gate.propose({
        subject: { kind: 'operation', operationId: OPERATION_ID },
        operationId: OPERATION_ID,
        operationClass: decision.operationClass,
        origin,
        payloadSnapshot: { changes },
        traceId,
      });
      return { status: 'pending', approvalId: request.id, expiresAt: request.expiresAt };
    }
    const { openAtLogin, ...storedChanges } = changes;
    if (openAtLogin !== undefined) {
      await this.#loginItems.saveOpenAtLogin(openAtLogin);
    }
    if (Object.keys(storedChanges).length > 0) {
      await this.#store.save(storedChanges);
    }
    await this.#bus.emit({
      type: APP_PREFERENCES_CHANGED.type,
      source: SYSTEM_SOURCE,
      traceId,
      payload: { changes },
    });
    return { status: 'saved', preferences: await this.#getAppPreferences.getAppPreferences() };
  }
}
