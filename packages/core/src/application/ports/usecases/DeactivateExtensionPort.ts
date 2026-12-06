/**
 * Takes an extension offline: its capabilities leave the registry and its shipped flows go
 * inactive. The approval stands; the next load revalidates everything.
 */
export interface DeactivateExtensionPort {
  deactivateExtension(input: DeactivateExtensionInput): Promise<DeactivateExtensionResult>;
}

export interface DeactivateExtensionInput {
  readonly extensionId: string;
  readonly traceId: string;
}

export interface DeactivateExtensionResult {
  readonly status: 'deactivated';
  readonly wasLoaded: boolean;
}
