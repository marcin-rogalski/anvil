import type { composedUsecases } from './composedUsecases';

type Usecases = ReturnType<typeof composedUsecases>;

/**
 * The driving-port registry: every usecase port a driving surface may expose. The MCP
 * parity gate (ADR-0007) walks it against the tool catalog — a port missing from both
 * the catalog and the parity allowlist fails the build.
 */
export const DRIVING_PORTS = [
  'recordEvent',
  'listFacts',
  'searchFacts',
  'invokeCapability',
  'saveFlow',
  'listFlows',
  'activateRevision',
  'revertToRevision',
  'deactivateFlow',
  'startFlowRun',
  'cancelRun',
  'listSchedules',
  'runScheduleNow',
  'discoverExtensions',
  'approveExtension',
  'deactivateExtension',
  'revalidateExtension',
  'revokeExtension',
  'setExtensionEnabled',
  'getExtensionSettings',
  'saveExtensionSettings',
  'getAppPreferences',
  'saveAppPreferences',
  'requestApproval',
  'decideApproval',
  'listApprovals',
] as const satisfies readonly (keyof Usecases)[];

export type DrivingPortName = (typeof DRIVING_PORTS)[number];
