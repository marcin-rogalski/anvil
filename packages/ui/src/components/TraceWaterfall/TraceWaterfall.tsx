import type { FactDto } from '@anvil/sdk';
import type { TraceNode } from './factTree';

interface TraceWaterfallProps {
  nodes: readonly TraceNode[];
  onSelect: (fact: FactDto) => void;
}

/** Draws one trace as a waterfall: a row per fact, nested lists indenting the children. */
export function TraceWaterfall({ nodes, onSelect }: TraceWaterfallProps) {
  return (
    <ol className="anvil-trace-waterfall">
      {nodes.map((node) => (
        <li key={node.fact.id}>
          <button
            type="button"
            className={
              node.fact.priority === 'critical' ? 'anvil-trace-row is-critical' : 'anvil-trace-row'
            }
            onClick={() => onSelect(node.fact)}
          >
            <span className="anvil-trace-row-type">{node.fact.type}</span>
            <span className="anvil-trace-row-source">{node.fact.source}</span>
            <span className="anvil-trace-row-offset">+{node.offsetMs}ms</span>
          </button>
          {node.children.length === 0 ? null : (
            <TraceWaterfall nodes={node.children} onSelect={onSelect} />
          )}
        </li>
      ))}
    </ol>
  );
}
