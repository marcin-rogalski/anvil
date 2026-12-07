/**
 * Switches an approved extension on or off without touching its approval. Off unloads the
 * code and keeps the approval; on loads it again when it is approved.
 */
export interface SetExtensionEnabledPort {
  setExtensionEnabled(input: SetExtensionEnabledInput): Promise<SetExtensionEnabledResult>;
}

export interface SetExtensionEnabledInput {
  readonly extensionId: string;
  readonly directory: string;
  readonly enabled: boolean;
  readonly traceId: string;
}

export type SetExtensionEnabledResult =
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'enabled' | 'disabled'; readonly wasLoaded: boolean };
