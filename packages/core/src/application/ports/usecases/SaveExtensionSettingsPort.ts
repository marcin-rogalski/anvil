import type { ApprovalOrigin } from '../../../domain/ApprovalRequest';

/**
 * Stores an extension's settings after validating them against the module's schema; an
 * extension without a settings schema has nothing to validate against and is refused.
 * An agent origin proposes instead of saving, per the approval gate's class map.
 */
export interface SaveExtensionSettingsPort {
  saveExtensionSettings(input: SaveExtensionSettingsInput): Promise<SaveExtensionSettingsResult>;
}

export interface SaveExtensionSettingsInput {
  readonly extensionId: string;
  readonly values: unknown;
  readonly origin?: ApprovalOrigin | undefined;
  readonly traceId?: string | undefined;
}

export type SaveExtensionSettingsResult =
  | { readonly status: 'saved' }
  | { readonly status: 'pending'; readonly approvalId: string; readonly expiresAt: string }
  | { readonly status: 'rejected'; readonly reason: string };
