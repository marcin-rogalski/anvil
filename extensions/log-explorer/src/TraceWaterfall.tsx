import type { FactDto } from '@anvil/sdk';
import type { TraceNode } from './factTree';

interface TraceWaterfallProps {
  nodes: readonly TraceNode[];
  onSelect: (fact: FactDto) => void;
}

export function TraceWaterfall({ nodes, onSelect }: TraceWaterfallProps) {
  return (
    <ol className="trace-waterfall">
      {nodes.map((node) => (
        <li key={node.fact.id}>
          <button
            type="button"
            className={node.fact.priority === 'critical' ? 'trace-row is-critical' : 'trace-row'}
            onClick={() => onSelect(node.fact)}
          >
            <span className="trace-row-type">{node.fact.type}</span>
            <span className="trace-row-source">{node.fact.source}</span>
            <span className="trace-row-offset">+{node.offsetMs}ms</span>
          </button>
          {node.children.length === 0 ? null : (
            <TraceWaterfall nodes={node.children} onSelect={onSelect} />
          )}
        </li>
      ))}
    </ol>
  );
}
