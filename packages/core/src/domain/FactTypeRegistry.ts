import type { FactTypeDescriptor } from './FactType';
import { isNamespacedFactType } from './FactType';

export class RegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegistrationError';
  }
}

export class FactTypeRegistry {
  readonly #descriptors = new Map<string, FactTypeDescriptor>();

  register(descriptor: FactTypeDescriptor): void {
    if (!isNamespacedFactType(descriptor.type)) {
      throw new RegistrationError(`fact type "${descriptor.type}" is not namespaced`);
    }
    if (this.#descriptors.has(descriptor.type)) {
      throw new RegistrationError(`fact type "${descriptor.type}" is already registered`);
    }
    this.#descriptors.set(descriptor.type, descriptor);
  }

  get(type: string): FactTypeDescriptor | undefined {
    return this.#descriptors.get(type);
  }

  /** Unknown types pass silently: unload unregisters what the extension declared, once. */
  unregister(type: string): void {
    this.#descriptors.delete(type);
  }
}
