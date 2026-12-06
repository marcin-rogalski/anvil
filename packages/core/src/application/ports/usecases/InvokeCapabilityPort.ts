import type { PermissionToken } from '@anvil/sdk';

/**
 * The one door into a capability: resolve, validate, check permissions, run, validate.
 * Refusals come back as results, never throw past the gate.
 */
export interface InvokeCapabilityPort {
  invokeCapability(input: InvokeCapabilityInput): Promise<InvokeCapabilityResult>;
}

export interface InvokeCapabilityInput {
  readonly capabilityId: string;
  readonly input: unknown;
  readonly traceId: string;
  readonly grantedPermissions: readonly PermissionToken[];
}

export type InvokeRejectionReason = 'unknownCapability' | 'invalidInput' | 'missingPermission';

export type InvokeCapabilityResult =
  | { readonly status: 'invoked'; readonly output: unknown }
  | { readonly status: 'rejected'; readonly reason: InvokeRejectionReason }
  | { readonly status: 'failed'; readonly error: string };
