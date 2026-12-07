import type { AppPreferences } from '../../../domain/AppPreferences';

/**
 * Reads every app preference: defaults overlaid with each stored field that still passes
 * its schema. A read never fails.
 */
export interface GetAppPreferencesPort {
  getAppPreferences(): Promise<AppPreferences>;
}
