import type { SystemStatusDto } from '@anvil/sdk';

/** Where the app's one HTTP listener stands, as a question the window asks of the
 * running app. The answer reflects the live process, never a stored record. */
export interface SystemStatusPort {
  getSystemStatus(): SystemStatusDto;
}
