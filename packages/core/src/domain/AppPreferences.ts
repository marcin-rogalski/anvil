import { z } from 'zod';
import type { ApprovalRequest } from './ApprovalRequest';

export const appPreferencesSchema = z
  .object({
    theme: z.enum(['system', 'dark', 'light', 'high-contrast']),
    openOnSurfaceId: z.string().min(1).nullable(),
    keepRunningWithWindowsClosed: z.boolean(),
    openAtLogin: z.boolean(),
    startMinimized: z.boolean(),
    showApprovalPrompt: z.boolean(),
    approvalExpiryMinutes: z.number().int().positive().max(525_600).nullable(),
    alwaysApprovedOperationIds: z.array(z.string().min(1)),
    listenerPort: z.number().int().min(1).max(65535),
  })
  .strict();

export const appPreferenceChangesSchema = appPreferencesSchema.partial();

export type AppPreferenceChanges = z.infer<typeof appPreferenceChangesSchema>;

/**
 * The user's choices for the app itself, stored by the core. `theme` 'system' resolves to dark
 * or light from the OS and follows OS changes; `openOnSurfaceId` null means the surface the
 * window last showed; `approvalExpiryMinutes` null means a proposal never expires.
 * `openAtLogin` lives with the operating system, never in the store. `startMinimized` makes
 * every start wait in the menu bar like a login launch, until the tray opens a window.
 * `alwaysApprovedOperationIds` names the gated operations the gate executes without proposing.
 */
export type AppPreferences = z.infer<typeof appPreferencesSchema>;

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  theme: 'dark',
  openOnSurfaceId: null,
  keepRunningWithWindowsClosed: true,
  openAtLogin: false,
  startMinimized: false,
  showApprovalPrompt: true,
  approvalExpiryMinutes: 60,
  alwaysApprovedOperationIds: [],
  listenerPort: 43117,
};

/** The defaults overlaid with every stored field that parses; `openAtLogin` is never stored. */
export function calculateAppPreferencesFromStored(
  stored: Readonly<Record<string, unknown>>,
): AppPreferences {
  const fieldSchemas = appPreferencesSchema.shape;
  const preferences: Record<string, unknown> = { ...DEFAULT_APP_PREFERENCES };
  for (const [name, value] of Object.entries(stored)) {
    if (name === 'openAtLogin' || !Object.hasOwn(fieldSchemas, name)) {
      continue;
    }
    const parsed = fieldSchemas[name as keyof AppPreferences].safeParse(value);
    if (parsed.success) {
      preferences[name] = parsed.data;
    }
  }
  return preferences as AppPreferences;
}

/** The changes a pending app-preferences proposal froze, or undefined for any other approval. */
export function findAppPreferenceChangesFromApproval(
  approval: ApprovalRequest,
): AppPreferenceChanges | undefined {
  const { subject } = approval;
  if (subject.kind !== 'operation' || subject.operationId !== 'app.preferences.save') {
    return undefined;
  }
  const parsed = z
    .object({ changes: appPreferenceChangesSchema })
    .safeParse(approval.payloadSnapshot);
  return parsed.success ? parsed.data.changes : undefined;
}
