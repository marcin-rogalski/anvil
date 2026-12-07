import { z } from 'zod';

export const appPreferencesSchema = z
  .object({
    theme: z.enum(['dark', 'light', 'high-contrast']),
    openOnSurfaceId: z.string().min(1).nullable(),
    keepRunningWithWindowsClosed: z.boolean(),
    openAtLogin: z.boolean(),
    showApprovalPrompt: z.boolean(),
    approvalExpiryMinutes: z.number().int().positive().nullable(),
    listenerPort: z.number().int().min(1).max(65535),
  })
  .strict();

export const appPreferenceChangesSchema = appPreferencesSchema.partial();

/**
 * The user's choices for the app itself, stored by the core. `openOnSurfaceId` null means the
 * surface the window last showed; `approvalExpiryMinutes` null means a proposal never expires.
 * `openAtLogin` lives with the operating system, never in the store.
 */
export type AppPreferences = z.infer<typeof appPreferencesSchema>;

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  theme: 'dark',
  openOnSurfaceId: null,
  keepRunningWithWindowsClosed: true,
  openAtLogin: false,
  showApprovalPrompt: true,
  approvalExpiryMinutes: 60,
  listenerPort: 43117,
};
