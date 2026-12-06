/**
 * Stores an extension's settings after validating them against the module's schema; an
 * extension without a settings schema has nothing to validate against and is refused.
 */
export interface SaveExtensionSettingsPort {
  saveExtensionSettings(input: SaveExtensionSettingsInput): Promise<SaveExtensionSettingsResult>;
}

export interface SaveExtensionSettingsInput {
  readonly extensionId: string;
  readonly values: unknown;
}

export type SaveExtensionSettingsResult =
  | { readonly status: 'saved' }
  | { readonly status: 'rejected'; readonly reason: string };
