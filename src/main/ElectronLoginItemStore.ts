import { app } from 'electron';
import type { LoginItemStorePort } from '@anvil/core';

export class ElectronLoginItemStore implements LoginItemStorePort {
  // Electron's login item API exists on these platforms only.
  static readonly #hasLoginItems = process.platform === 'darwin' || process.platform === 'win32';

  async getOpenAtLogin(): Promise<boolean> {
    return ElectronLoginItemStore.#hasLoginItems && app.getLoginItemSettings().openAtLogin;
  }

  async saveOpenAtLogin(openAtLogin: boolean): Promise<void> {
    if (!ElectronLoginItemStore.#hasLoginItems) {
      throw new Error('Open at login is not available on this platform.');
    }
    app.setLoginItemSettings({ openAtLogin });
  }
}
