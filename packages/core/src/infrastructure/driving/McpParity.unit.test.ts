import { describe, expect, it } from 'vitest';
import { DRIVING_PORTS } from '../../DrivingPorts';
import { findParityGaps } from './McpParity';
import { MCP_PARITY_ALLOWLIST } from './McpParityAllowlist';
import { buildMcpTools } from './McpToolCatalog';

describe('McpParity', () => {
  it('finds no gaps in the real catalog and the real allowlist', () => {
    expect(findParityGaps(buildMcpTools(), MCP_PARITY_ALLOWLIST)).toEqual([]);
  });

  it('fails a port hidden from the tools — the test for the test', () => {
    const hidden = buildMcpTools().filter((tool) => tool.port !== 'listFacts');
    expect(findParityGaps(hidden, MCP_PARITY_ALLOWLIST)).toEqual([
      { port: 'listFacts', problem: 'noTool' },
    ]);
  });

  it('flags an allowlist entry whose port has since gained a tool', () => {
    const tools = [{ port: 'activateRevision' as const }];
    expect(findParityGaps(tools, MCP_PARITY_ALLOWLIST)).toContainEqual({
      port: 'activateRevision',
      problem: 'staleAllowlist',
    });
  });

  it('accepts a full fixture catalog against an empty allowlist', () => {
    const tools = DRIVING_PORTS.map((port) => ({ port }));
    expect(findParityGaps(tools, {})).toEqual([]);
  });
});
