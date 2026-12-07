import type { FactDto } from '@anvil/sdk';

export interface TraceNode {
  fact: FactDto;
  depth: number;
  offsetMs: number;
  children: TraceNode[];
}

/**
 * Nests the facts of one trace under the fact that owns their parent span. Built in seq
 * order, so a node only ever attaches to an earlier node: orphans and cycles become roots.
 */
export function buildTraceTree(facts: readonly FactDto[]): TraceNode[] {
  const sorted = [...facts].sort((a, b) => a.seq - b.seq);
  const bySpan = new Map<string, TraceNode>();
  const roots: TraceNode[] = [];
  let start: number | undefined;
  for (const fact of sorted) {
    if (start === undefined) start = Date.parse(fact.time);
    const node: TraceNode = {
      fact,
      depth: 0,
      offsetMs: Date.parse(fact.time) - start,
      children: [],
    };
    const parent = fact.parentSpanId === undefined ? undefined : bySpan.get(fact.parentSpanId);
    if (parent === undefined) {
      roots.push(node);
    } else {
      parent.children.push(node);
      node.depth = parent.depth + 1;
    }
    if (fact.spanId !== undefined) bySpan.set(fact.spanId, node);
  }
  return roots;
}
