import { readFileSync } from 'node:fs';

import type { AppPreferenceStorePort } from '../application/ports/adapters/AppPreferenceStorePort';

// ADR-0014: the expiry left the approval config file; the first start carries its value over.
export class ApprovalExpiryMigration {
  readonly #store: AppPreferenceStorePort;
  readonly #approvalConfigPath: string;

  constructor(deps: { store: AppPreferenceStorePort; approvalConfigPath: string }) {
    this.#store = deps.store;
    this.#approvalConfigPath = deps.approvalConfigPath;
  }

  async run(): Promise<void> {
    const stored = await this.#store.get();
    if (Object.hasOwn(stored, 'approvalExpiryMinutes')) {
      return;
    }
    const legacyMinutes = this.#readLegacyMinutes();
    if (legacyMinutes !== undefined) {
      await this.#store.save({ approvalExpiryMinutes: legacyMinutes });
    }
  }

  #readLegacyMinutes(): number | undefined {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.#approvalConfigPath, 'utf8'));
      if (typeof parsed !== 'object' || parsed === null) {
        return undefined;
      }
      const minutes = (parsed as { approvalTtlMinutes?: unknown }).approvalTtlMinutes;
      return typeof minutes === 'number' && Number.isInteger(minutes) && minutes > 0
        ? minutes
        : undefined;
    } catch {
      return undefined;
    }
  }
}
