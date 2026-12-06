import { DRIVING_PORTS, type DrivingPortName } from '../../DrivingPorts';
import type { McpToolDefinition } from './McpToolCatalog';

export interface McpParityGap {
  readonly port: DrivingPortName;
  /** 'noTool': a port neither tool nor allowlist covers. 'staleAllowlist': the port gained a tool and the entry must go. */
  readonly problem: 'noTool' | 'staleAllowlist';
}

/** The parity check itself (ADR-0007): every driving port carries a tool, or the
 * allowlist names it with a reason — and an allowlist entry for a port that now has a
 * tool is itself a failure, so the list cannot rot into a dump. */
export function findParityGaps(
  tools: readonly Pick<McpToolDefinition, 'port'>[],
  allowlist: Readonly<Partial<Record<DrivingPortName, string>>>,
): McpParityGap[] {
  const covered = new Set(tools.flatMap((tool) => (tool.port === undefined ? [] : [tool.port])));
  const gaps: McpParityGap[] = [];
  for (const port of DRIVING_PORTS) {
    if (!covered.has(port) && !Object.hasOwn(allowlist, port)) {
      gaps.push({ port, problem: 'noTool' });
    }
  }
  for (const port of Object.keys(allowlist) as DrivingPortName[]) {
    if (covered.has(port)) {
      gaps.push({ port, problem: 'staleAllowlist' });
    }
  }
  return gaps;
}
