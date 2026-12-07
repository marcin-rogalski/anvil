import type { OperationClassMap } from '../../../domain/OperationClassMap';

/**
 * The approval gate's configuration: the operation class map.
 * Missing or invalid configuration falls back to the documented defaults.
 */
export interface ApprovalConfigPort {
  getOperationClasses(): Promise<OperationClassMap>;
  saveOperationClasses(map: OperationClassMap): Promise<void>;
}
