import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { DRIVING_PORTS } from '../../DrivingPorts';
import { SYSTEM_ECHO } from '../driven/SystemEcho';
import { SYSTEM_NOW } from '../driven/SystemNow';
import { buildMcpTools } from './McpToolCatalog';

describe('McpToolCatalog', () => {
  it('names every tool uniquely in the dotted mold and describes it', () => {
    const tools = buildMcpTools();
    const names = tools.map((tool) => tool.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/);
      expect(tool.description.length).toBeGreaterThan(40);
    }
  });

  it('rides only ports the driving-port registry names', () => {
    const registered = new Set<string>(DRIVING_PORTS);
    for (const tool of buildMcpTools()) {
      if (tool.port !== undefined) {
        expect(registered.has(tool.port)).toBe(true);
      }
    }
  });

  it('converts every tool input schema to a valid object JSON Schema', () => {
    for (const tool of buildMcpTools()) {
      const json = z.toJSONSchema(tool.inputSchema);
      expect(json).toMatchObject({ type: 'object' });
      expect(typeof json.properties).toBe('object');
    }
  });

  it('converts the system capability schemas the same way the tool schemas convert', () => {
    for (const capability of [SYSTEM_ECHO, SYSTEM_NOW]) {
      expect(z.toJSONSchema(capability.descriptor.inputSchema)).toMatchObject({ type: 'object' });
      // An output schema is any type: system.now answers with a bare string.
      expect(typeof z.toJSONSchema(capability.descriptor.outputSchema).type).toBe('string');
    }
  });
});
