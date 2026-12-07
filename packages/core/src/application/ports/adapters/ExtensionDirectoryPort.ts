import type { SettingsContribution, ViewContribution } from '@anvil/sdk';

/**
 * What is installed: every extension folder under the given roots and its state — an
 * invalid manifest, or an approval that is missing or no longer matches the bytes.
 */
export interface ExtensionDirectoryPort {
  discover(roots: readonly string[]): Promise<DiscoveredExtension[]>;
}

export interface DiscoveredExtension {
  readonly extensionId: string;
  readonly directory: string;
  readonly status: 'invalid' | 'pending' | 'approved';
  readonly invalidReason?: string | undefined;
  // Both come from the manifest; an invalid folder has neither.
  readonly version?: string | undefined;
  readonly views?: readonly ViewContribution[] | undefined;
  readonly settings?: readonly SettingsContribution[] | undefined;
}
