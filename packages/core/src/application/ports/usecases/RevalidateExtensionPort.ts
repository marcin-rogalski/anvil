/**
 * Checks a loaded extension against its approval after its folder changed on disk: when
 * the bytes diverged — or the folder broke — the extension is deactivated and awaits
 * re-approval.
 */
export interface RevalidateExtensionPort {
  revalidateExtension(input: RevalidateExtensionInput): Promise<RevalidateExtensionResult>;
}

export interface RevalidateExtensionInput {
  readonly directory: string;
  readonly traceId: string;
}

export interface RevalidateExtensionResult {
  readonly status: 'revalidated';
  readonly unloaded: boolean;
}
