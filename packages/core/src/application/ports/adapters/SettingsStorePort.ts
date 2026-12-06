/**
 * Per-extension option values as opaque JSON. Validation against the extension's settings
 * schema is the usecase's job; the store only answers where the values are.
 */
export interface SettingsStorePort {
  get(extensionId: string): Promise<Record<string, unknown> | undefined>;
  save(extensionId: string, values: Record<string, unknown>): Promise<void>;
}
