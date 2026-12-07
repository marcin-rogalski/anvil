import { describe, expect, it } from 'vitest';
import { SYSTEM_PING } from './FactType';
import { FactTypeRegistry, RegistrationError } from './FactTypeRegistry';

describe('FactTypeRegistry', () => {
  it('looks up a registered type by id', () => {
    const registry = new FactTypeRegistry();
    registry.register(SYSTEM_PING);
    expect(registry.get('system.ping')).toBe(SYSTEM_PING);
    expect(registry.get('system.unknown')).toBeUndefined();
  });

  it('fails loudly when a type is registered twice', () => {
    const registry = new FactTypeRegistry();
    registry.register(SYSTEM_PING);
    expect(() => registry.register(SYSTEM_PING)).toThrow(RegistrationError);
  });

  it('fails loudly when a conflicting descriptor reuses a type', () => {
    const registry = new FactTypeRegistry();
    registry.register(SYSTEM_PING);
    const conflicting = { ...SYSTEM_PING, defaultPriority: 'critical' as const };
    expect(() => registry.register(conflicting)).toThrow(RegistrationError);
  });

  it('fails loudly when a type is not namespaced', () => {
    const registry = new FactTypeRegistry();
    const flat = { type: 'ping', description: 'flat', defaultPriority: 'low' as const };
    expect(() => registry.register(flat)).toThrow(RegistrationError);
  });

  it('removes a type on unregister, freeing the id for a new descriptor', () => {
    const registry = new FactTypeRegistry();
    registry.register(SYSTEM_PING);
    registry.unregister('system.ping');
    expect(registry.get('system.ping')).toBeUndefined();
    const replaced = { ...SYSTEM_PING, description: 'Re-declared after unload.' };
    expect(() => registry.register(replaced)).not.toThrow();
  });

  it('passes silently when unregistering a type nobody registered', () => {
    const registry = new FactTypeRegistry();
    expect(() => registry.unregister('system.neverRegistered')).not.toThrow();
  });
});
