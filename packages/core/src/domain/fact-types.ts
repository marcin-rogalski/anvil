export type FactPriority = 'critical' | 'normal' | 'low';

export interface FactTypeDescriptor {
  readonly type: string;
  readonly description: string;
  readonly defaultPriority: FactPriority;
}

export const SYSTEM_PING: FactTypeDescriptor = {
  type: 'system.ping',
  description: 'A source reported alive; appended on startup and on schedule ticks.',
  defaultPriority: 'low',
};

export function isNamespacedFactType(type: string): boolean {
  return /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(type);
}
