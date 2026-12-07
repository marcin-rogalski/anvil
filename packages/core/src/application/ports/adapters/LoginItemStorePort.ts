/**
 * The operating system's record of whether Anvil starts at login. Saving may throw where
 * the platform has no such record.
 */
export interface LoginItemStorePort {
  getOpenAtLogin(): Promise<boolean>;
  saveOpenAtLogin(openAtLogin: boolean): Promise<void>;
}
