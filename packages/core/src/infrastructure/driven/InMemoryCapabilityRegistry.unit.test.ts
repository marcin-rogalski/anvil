import { describe, expect, it } from 'vitest';
import { defineCapability, type PermissionToken } from '@anvil/sdk';
import { z } from 'zod';
import { InMemoryCapabilityRegistry } from './InMemoryCapabilityRegistry';

const input = z.object({ text: z.string() });
const output = z.object({ echoed: z.string() });

function capability(
  id: string,
  permissions: readonly PermissionToken[] = [],
): ReturnType<typeof defineCapability<typeof input, typeof output>> {
  return defineCapability({
    id,
    description: `Test capability ${id}.`,
    input,
    output,
    permissions,
    run: (received) => ({ echoed: received.text }),
  });
}

describe('InMemoryCapabilityRegistry', () => {
  it('gets back a registered capability and nothing for an unknown id', () => {
    const registry = new InMemoryCapabilityRegistry();
    const echo = capability('system.echo');
    registry.register(echo);

    expect(registry.get('system.echo')).toBe(echo);
    expect(registry.get('system.missing')).toBeUndefined();
  });

  it('refuses a duplicate id', () => {
    const registry = new InMemoryCapabilityRegistry();
    registry.register(capability('system.echo'));

    expect(() => registry.register(capability('system.echo'))).toThrow(/already registered/);
  });

  it('unregisters a capability and stays silent for an unknown id', () => {
    const registry = new InMemoryCapabilityRegistry();
    registry.register(capability('system.echo'));

    registry.unregister('system.echo');

    expect(registry.get('system.echo')).toBeUndefined();
    expect(() => registry.unregister('system.missing')).not.toThrow();
  });

  it('lists every registration in registration order', () => {
    const registry = new InMemoryCapabilityRegistry();
    registry.register(capability('system.echo'));
    registry.register(capability('system.now'));

    expect(registry.list().map((registered) => registered.descriptor.id)).toEqual([
      'system.echo',
      'system.now',
    ]);
  });

  it('lists filtered by declared permission', () => {
    const registry = new InMemoryCapabilityRegistry();
    registry.register(capability('provider.chat', ['net.local']));
    registry.register(capability('system.echo'));

    expect(
      registry.list({ permission: 'net.local' }).map((registered) => registered.descriptor.id),
    ).toEqual(['provider.chat']);
    expect(registry.list()).toHaveLength(2);
  });
});
