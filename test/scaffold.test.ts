import { describe, expect, it } from 'vitest';
import { composedUsecases } from '@anvil/core';
import type { ExtensionDefinition } from '@anvil/sdk';
import { Placeholder, tokenLayers } from '@anvil/ui';

describe('scaffold', () => {
  it('resolves every workspace package from desktop', () => {
    expect(composedUsecases).toEqual({});
    expect(tokenLayers).toEqual(['primitives', 'semantic', 'component']);
    expect(typeof Placeholder).toBe('function');
    const definition: ExtensionDefinition = { id: 'scratch' };
    expect(definition.id).toBe('scratch');
  });
});
