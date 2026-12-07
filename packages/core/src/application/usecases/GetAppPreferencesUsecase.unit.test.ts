import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_PREFERENCES } from '../../domain/AppPreferences';
import type { AppPreferenceStorePort } from '../ports/adapters/AppPreferenceStorePort';
import type { LoginItemStorePort } from '../ports/adapters/LoginItemStorePort';
import { GetAppPreferencesUsecase } from './GetAppPreferencesUsecase';

function usecaseStoring(
  stored: Record<string, unknown>,
  isOpenAtLoginInSystem = false,
): GetAppPreferencesUsecase {
  const store: AppPreferenceStorePort = {
    async get() {
      return stored;
    },
    async save() {},
  };
  const loginItems: LoginItemStorePort = {
    async getOpenAtLogin() {
      return isOpenAtLoginInSystem;
    },
    async saveOpenAtLogin() {},
  };
  return new GetAppPreferencesUsecase({ store, loginItems });
}

describe('GetAppPreferencesUsecase', () => {
  it('answers the defaults while nothing is stored', async () => {
    expect(await usecaseStoring({}).getAppPreferences()).toEqual(DEFAULT_APP_PREFERENCES);
  });

  it('overlays the stored fields on the defaults', async () => {
    const preferences = await usecaseStoring({
      theme: 'light',
      approvalExpiryMinutes: null,
      openOnSurfaceId: 'chat.surface',
    }).getAppPreferences();
    expect(preferences).toEqual({
      ...DEFAULT_APP_PREFERENCES,
      theme: 'light',
      approvalExpiryMinutes: null,
      openOnSurfaceId: 'chat.surface',
    });
  });

  it('falls back to the default for a stored field that fails its schema', async () => {
    const preferences = await usecaseStoring({
      theme: 'sepia',
      listenerPort: 70000,
      showApprovalPrompt: false,
    }).getAppPreferences();
    expect(preferences).toEqual({ ...DEFAULT_APP_PREFERENCES, showApprovalPrompt: false });
  });

  it('ignores a stored field the schema does not know', async () => {
    const preferences = await usecaseStoring({ fontSize: 14 }).getAppPreferences();
    expect(preferences).toEqual(DEFAULT_APP_PREFERENCES);
  });

  it('answers open at login from the operating system', async () => {
    const preferences = await usecaseStoring({}, true).getAppPreferences();
    expect(preferences).toEqual({ ...DEFAULT_APP_PREFERENCES, openAtLogin: true });
  });

  it('ignores a stored openAtLogin row', async () => {
    expect(await usecaseStoring({ openAtLogin: true }, false).getAppPreferences()).toEqual(
      DEFAULT_APP_PREFERENCES,
    );
    expect(
      (await usecaseStoring({ openAtLogin: false }, true).getAppPreferences()).openAtLogin,
    ).toBe(true);
  });
});
