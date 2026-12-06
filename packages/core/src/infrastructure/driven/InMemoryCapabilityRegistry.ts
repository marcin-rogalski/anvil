import type { RegisteredCapability } from '@anvil/sdk';
import type {
  CapabilityListFilter,
  CapabilityRegistryPort,
} from '../../application/ports/adapters/CapabilityRegistryPort';

export class InMemoryCapabilityRegistry implements CapabilityRegistryPort {
  readonly #capabilities = new Map<string, RegisteredCapability>();

  register(capability: RegisteredCapability): void {
    const { id } = capability.descriptor;
    if (this.#capabilities.has(id)) {
      throw new Error(`capability "${id}" is already registered`);
    }
    this.#capabilities.set(id, capability);
  }

  unregister(capabilityId: string): void {
    this.#capabilities.delete(capabilityId);
  }

  get(capabilityId: string): RegisteredCapability | undefined {
    return this.#capabilities.get(capabilityId);
  }

  list(filter?: CapabilityListFilter): RegisteredCapability[] {
    const all = [...this.#capabilities.values()];
    const permission = filter?.permission;
    if (!permission) {
      return all;
    }
    return all.filter((capability) => capability.descriptor.permissions.includes(permission));
  }
}
