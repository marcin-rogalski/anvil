import { describe, expect, it } from 'vitest';
import { SourceRegistrationError, SourceRegistry } from './SourceRegistry';

describe('SourceRegistry', () => {
  it('reports registered sources', () => {
    const registry = new SourceRegistry();
    registry.register('system');
    expect(registry.has('system')).toBe(true);
    expect(registry.has('ha-bridge')).toBe(false);
  });

  it('fails loudly when a source is registered twice', () => {
    const registry = new SourceRegistry();
    registry.register('system');
    expect(() => registry.register('system')).toThrow(SourceRegistrationError);
  });
});
