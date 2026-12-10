import type { PermissionToken } from '@anvil/sdk';
import type { Fact } from '../../../domain/Fact';
import type { Blackboard } from '../../services/Blackboard';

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
  /** The run's blackboard; without one the gate keeps it per invocation. */
  readonly blackboard?: Blackboard | undefined;
  /** Fires when the run is cancelled; without one the gate offers a signal that never fires. */
  readonly signal?: AbortSignal | undefined;
  /** The fact that triggered the run; direct invocations carry none. */
  readonly triggerFact?: Fact | undefined;
  /** The extension the door invoked this from; the directory stamps it on contributions. */
  readonly callerExtensionId?: string | undefined;
}

export type InvokeRejectionReason = 'unknownCapability' | 'invalidInput' | 'missingPermission';

export type InvokeCapabilityResult =
  | { readonly status: 'invoked'; readonly output: unknown }
  | { readonly status: 'rejected'; readonly reason: InvokeRejectionReason }
  | { readonly status: 'failed'; readonly error: string };
