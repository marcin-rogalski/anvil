/**
 * Removes an extension's approval and unloads it: a loaded extension's capabilities leave
 * the registry. Revoking an unknown extension is silent, like the store behind it.
 */
export interface RevokeExtensionPort {
  revokeExtension(input: RevokeExtensionInput): Promise<RevokeExtensionResult>;
}

export interface RevokeExtensionInput {
  readonly extensionId: string;
  readonly traceId: string;
}

export interface RevokeExtensionResult {
  readonly status: 'revoked';
  readonly wasLoaded: boolean;
}
