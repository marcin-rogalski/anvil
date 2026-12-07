import {
  calculateAppPreferencesFromStored,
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
    const preferences = calculateAppPreferencesFromStored(await this.#store.get());
    return { ...preferences, openAtLogin: await this.#loginItems.getOpenAtLogin() };
  }
}
