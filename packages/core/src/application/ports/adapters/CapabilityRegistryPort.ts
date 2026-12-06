import type { PermissionToken, RegisteredCapability } from '@anvil/sdk';

/**
 * The registry of capabilities: where an id resolves to a definition. Registering a
 * duplicate id throws; unregistering an unknown id is silent; get returns undefined
 * for an unknown id.
 */
export interface CapabilityRegistryPort {
  register(capability: RegisteredCapability): void;
  unregister(capabilityId: string): void;
  get(capabilityId: string): RegisteredCapability | undefined;
  list(filter?: CapabilityListFilter): RegisteredCapability[];
}

export interface CapabilityListFilter {
  readonly permission?: PermissionToken | undefined;
}
