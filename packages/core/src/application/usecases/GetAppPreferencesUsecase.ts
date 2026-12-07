import {
  DEFAULT_APP_PREFERENCES,
  appPreferencesSchema,
  type AppPreferences,
} from '../../domain/AppPreferences';
import type { AppPreferenceStorePort } from '../ports/adapters/AppPreferenceStorePort';
import type { GetAppPreferencesPort } from '../ports/usecases/GetAppPreferencesPort';

export class GetAppPreferencesUsecase implements GetAppPreferencesPort {
  readonly #store: AppPreferenceStorePort;

  constructor(deps: { store: AppPreferenceStorePort }) {
    this.#store = deps.store;
  }

  async getAppPreferences(): Promise<AppPreferences> {
    const stored = await this.#store.get();
    const fieldSchemas = appPreferencesSchema.shape;
    const preferences: Record<string, unknown> = { ...DEFAULT_APP_PREFERENCES };
    for (const [name, value] of Object.entries(stored)) {
      if (!Object.hasOwn(fieldSchemas, name)) {
        continue;
      }
      const parsed = fieldSchemas[name as keyof AppPreferences].safeParse(value);
      if (parsed.success) {
        preferences[name] = parsed.data;
      }
    }
    return preferences as AppPreferences;
  }
}
