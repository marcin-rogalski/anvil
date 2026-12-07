import {
  DEFAULT_APP_PREFERENCES,
  appPreferencesSchema,
  type AppPreferences,
} from '../../domain/AppPreferences';
import type { AppPreferenceStorePort } from '../ports/adapters/AppPreferenceStorePort';
import type { LoginItemStorePort } from '../ports/adapters/LoginItemStorePort';
import type { GetAppPreferencesPort } from '../ports/usecases/GetAppPreferencesPort';

export class GetAppPreferencesUsecase implements GetAppPreferencesPort {
  readonly #store: AppPreferenceStorePort;
  readonly #loginItems: LoginItemStorePort;

  constructor(deps: { store: AppPreferenceStorePort; loginItems: LoginItemStorePort }) {
    this.#store = deps.store;
    this.#loginItems = deps.loginItems;
  }

  async getAppPreferences(): Promise<AppPreferences> {
    const stored = await this.#store.get();
    const fieldSchemas = appPreferencesSchema.shape;
    const preferences: Record<string, unknown> = { ...DEFAULT_APP_PREFERENCES };
    for (const [name, value] of Object.entries(stored)) {
      if (name === 'openAtLogin' || !Object.hasOwn(fieldSchemas, name)) {
        continue;
      }
      const parsed = fieldSchemas[name as keyof AppPreferences].safeParse(value);
      if (parsed.success) {
        preferences[name] = parsed.data;
      }
    }
    preferences.openAtLogin = await this.#loginItems.getOpenAtLogin();
    return preferences as AppPreferences;
  }
}
