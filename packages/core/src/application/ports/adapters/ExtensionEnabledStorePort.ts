/**
 * Whether an approved extension is switched on. Absence means on: an extension that has
 * never been toggled is enabled. The store answers where the flag is, not what it means.
 */
export interface ExtensionEnabledStorePort {
  get(extensionId: string): Promise<boolean | undefined>;
  save(extensionId: string, enabled: boolean): Promise<void>;
}
