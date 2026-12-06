import type { OperationClassMap } from '../../../domain/OperationClassMap';

/**
 * The approval gate's configuration: the operation class map and the pending TTL.
 * Missing or invalid configuration falls back to the documented defaults.
 */
export interface ApprovalConfigPort {
  getOperationClasses(): Promise<OperationClassMap>;
  getApprovalTtlMinutes(): Promise<number>;
  saveOperationClasses(map: OperationClassMap): Promise<void>;
}
