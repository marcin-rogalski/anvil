import type { LoginItemStorePort } from '../../application/ports/adapters/LoginItemStorePort';

export class MemoryLoginItemStore implements LoginItemStorePort {
  #openAtLogin = false;

  async getOpenAtLogin(): Promise<boolean> {
    return this.#openAtLogin;
  }

  async saveOpenAtLogin(openAtLogin: boolean): Promise<void> {
    this.#openAtLogin = openAtLogin;
  }
}
