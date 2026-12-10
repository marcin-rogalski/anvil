import { describe, expect, it } from 'vitest';
import { toolContributionSchema } from './Tool';

describe('toolContributionSchema', () => {
  it('accepts a minimal contribution', () => {
    const parsed = toolContributionSchema.safeParse({
      name: 'srv-1--add',
      serverId: 'srv-1',
      tool: 'add',
      trustClass: 'free',
    });
    expect(parsed.success).toBe(true);
  });

  it('keeps the optional fields when they are present', () => {
    const parsed = toolContributionSchema.safeParse({
      name: 'srv-1--add',
      description: 'Adds two numbers.',
      inputSchema: { type: 'object', properties: { a: { type: 'number' } } },
      serverId: 'srv-1',
      tool: 'add',
      trustClass: 'gated',
      extensionId: 'mcp.client',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.description).toBe('Adds two numbers.');
      expect(parsed.data.extensionId).toBe('mcp.client');
    }
  });

  it('rejects an empty name, server id or tool name', () => {
    for (const patch of [{ name: '' }, { serverId: '' }, { tool: '' }, { extensionId: '' }]) {
      const parsed = toolContributionSchema.safeParse({
        name: 'srv-1--add',
        serverId: 'srv-1',
        tool: 'add',
        trustClass: 'free',
        ...patch,
      });
      expect(parsed.success).toBe(false);
    }
  });

  it('rejects a trust class outside free and gated', () => {
    const parsed = toolContributionSchema.safeParse({
      name: 'srv-1--add',
      serverId: 'srv-1',
      tool: 'add',
      trustClass: 'humanAlways',
    });
    expect(parsed.success).toBe(false);
  });
});
