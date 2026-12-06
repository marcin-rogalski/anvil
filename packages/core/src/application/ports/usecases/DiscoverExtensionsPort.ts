import type { DiscoveredExtension } from '../adapters/ExtensionDirectoryPort';

/**
 * What is installed under the given roots. Every invalid folder is also recorded as a
 * fact, so a broken drop is visible even where the scan result is not.
 */
export interface DiscoverExtensionsPort {
  discoverExtensions(input: DiscoverExtensionsInput): Promise<DiscoveredExtension[]>;
}

export interface DiscoverExtensionsInput {
  readonly roots: readonly string[];
  readonly traceId: string;
}
