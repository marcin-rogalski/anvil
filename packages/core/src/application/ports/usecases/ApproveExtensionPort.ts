import type { FolderLoadResult } from '../adapters/ExtensionFolderPort';

/**
 * Pins an extension folder's exact bytes as approved, then loads them. The approval stands
 * even when the load is refused; the result says which happened. Loading is skipped while
 * the extension is switched off, and the result carries no load then.
 */
export interface ApproveExtensionPort {
  approveExtension(input: ApproveExtensionInput): Promise<ApproveExtensionResult>;
}

export interface ApproveExtensionInput {
  readonly extensionId: string;
  readonly directory: string;
  readonly traceId: string;
  /** Where the folder came from: shipped with anvil, or dropped in from outside. */
  readonly origin: 'first-party' | 'external';
}

export type ApproveExtensionResult =
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'approved'; readonly load: FolderLoadResult | undefined };
