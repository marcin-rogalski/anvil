import type { AppPreferences } from '../../../domain/AppPreferences';
import type { ApprovalOrigin } from '../../../domain/ApprovalRequest';

/**
 * Saves the given app preference fields and announces them as a fact. An agent origin
 * proposes instead of saving, per the approval gate's class map.
 */
export interface SaveAppPreferencesPort {
  saveAppPreferences(input: SaveAppPreferencesInput): Promise<SaveAppPreferencesResult>;
}

export interface SaveAppPreferencesInput {
  readonly changes: unknown;
  readonly origin?: ApprovalOrigin | undefined;
  readonly traceId?: string | undefined;
}

export type SaveAppPreferencesResult =
  | { readonly status: 'saved'; readonly preferences: AppPreferences }
  | { readonly status: 'pending'; readonly approvalId: string; readonly expiresAt: string }
  | { readonly status: 'rejected'; readonly reason: 'invalidPreferences' };
