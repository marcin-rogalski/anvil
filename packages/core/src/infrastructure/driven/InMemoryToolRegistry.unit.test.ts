import { describe, expect, it } from 'vitest';
import type { ToolContribution } from '@anvil/sdk';
import { InMemoryToolRegistry } from './InMemoryToolRegistry';

function contribution(name: string, extensionId?: string): ToolContribution {
  return {
    name,
    description: `Test tool ${name}.`,
    serverId: 'srv-1',
    tool: name.split('--')[1] ?? name,
    trustClass: 'free',
    ...(extensionId === undefined ? {} : { extensionId }),
  };
}

describe('InMemoryToolRegistry', () => {
  it('gets back a registered tool and nothing for an unknown name', () => {
    const registry = new InMemoryToolRegistry();
    const tool = contribution('srv-1--add');
    registry.register(tool);

    expect(registry.get('srv-1--add')).toBe(tool);
    expect(registry.get('srv-1--missing')).toBeUndefined();
  });

  it('replaces a tool registered under a taken name', () => {
    const registry = new InMemoryToolRegistry();
    registry.register(contribution('srv-1--add'));
    const replacement = { ...contribution('srv-1--add'), trustClass: 'gated' as const };
    registry.register(replacement);

    expect(registry.get('srv-1--add')).toBe(replacement);
    expect(registry.list()).toHaveLength(1);
  });

  it('unregisters a tool and stays silent for an unknown name', () => {
    const registry = new InMemoryToolRegistry();
    registry.register(contribution('srv-1--add'));

    registry.unregister('srv-1--add');

    expect(registry.get('srv-1--add')).toBeUndefined();
    expect(() => registry.unregister('srv-1--missing')).not.toThrow();
  });

  it('withdraws only the tools one extension contributed', () => {
    const registry = new InMemoryToolRegistry();
    registry.register(contribution('srv-1--add', 'demo.extension'));
    registry.register(contribution('srv-2--add', 'other.extension'));

    registry.unregisterForExtension('demo.extension');

    expect(registry.get('srv-1--add')).toBeUndefined();
    expect(registry.get('srv-2--add')).toBeDefined();
  });

  it('lists every registered tool', () => {
    const registry = new InMemoryToolRegistry();
    registry.register(contribution('srv-1--add'));
    registry.register(contribution('srv-2--echo'));

    expect(registry.list().map((tool) => tool.name)).toEqual(['srv-1--add', 'srv-2--echo']);
  });
});
