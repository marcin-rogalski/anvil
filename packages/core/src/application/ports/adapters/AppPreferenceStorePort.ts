import type { AppPreferences } from '../../../domain/AppPreferences';

/**
 * The stored app preference fields as raw JSON values. Validation against the preference
 * schema is the usecases' job; the store only answers which fields were saved.
 */
export interface AppPreferenceStorePort {
  get(): Promise<Readonly<Record<string, unknown>>>;
  save(changes: Partial<AppPreferences>): Promise<void>;
}
