import type { FolderLoadResult } from '../adapters/ExtensionFolderPort';

/**
 * Pins an extension folder's exact bytes as approved, then loads them. The approval stands
 * even when the load is refused; the result says which happened.
 */
export interface ApproveExtensionPort {
  approveExtension(input: ApproveExtensionInput): Promise<ApproveExtensionResult>;
}

export interface ApproveExtensionInput {
  readonly extensionId: string;
  readonly directory: string;
  readonly traceId: string;
}

export type ApproveExtensionResult =
  | { readonly status: 'rejected'; readonly reason: string }
  | { readonly status: 'approved'; readonly load: FolderLoadResult };
