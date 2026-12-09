/**
 * How much a human an operation needs: `free` runs for any origin, `gated` runs for a
 * human and is proposed by an agent, `humanAlways` is destructive and always carries a
 * human decision. The single source for "what needs a human".
 */
export type OperationClass = 'free' | 'gated' | 'humanAlways';

export type OperationClassMap = Readonly<Record<string, OperationClass>>;

/** The documented defaults; a config file's entries override these per key. */
export const DEFAULT_OPERATION_CLASS_MAP: OperationClassMap = {
  'fact.list': 'free',
  'fact.search': 'free',
  'flow.list': 'free',
  'extension.list': 'free',
  'approval.list': 'free',
  'flow.run': 'free',
  'flow.cancel': 'free',
  'flow.activate': 'gated',
  'extension.settings.save': 'gated',
  'approval.classMap.set': 'gated',
  'app.preferences.save': 'gated',
  'app.preferences.get': 'free',
  'extension.revoke': 'humanAlways',
};

/** Fail-closed: an operation the map does not know is gated, never free. */
export function classifyOperation(map: OperationClassMap, operationId: string): OperationClass {
  return map[operationId] ?? 'gated';
}
