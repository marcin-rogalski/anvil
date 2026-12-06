/**
 * Reads an extension's stored settings, validated against the module's schema on every
 * read: stale or hand-edited values are refused, never passed through.
 */
export interface GetExtensionSettingsPort {
  getExtensionSettings(input: GetExtensionSettingsInput): Promise<GetExtensionSettingsResult>;
}

export interface GetExtensionSettingsInput {
  readonly extensionId: string;
}

export type GetExtensionSettingsResult =
  | { readonly status: 'ok'; readonly values: unknown }
  | { readonly status: 'rejected'; readonly reason: string };
