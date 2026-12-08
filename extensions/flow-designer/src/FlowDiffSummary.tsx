import type { FlowDiff, FlowEdge, FlowNode } from '@anvil/sdk';
import { triggerSummary } from './triggerEditing';

function edgeSpan(edge: FlowEdge): string {
  const from =
    edge.from.output === undefined ? edge.from.node : `${edge.from.node}.${edge.from.output}`;
  return `${from} → ${edge.to.node}.${edge.to.input}`;
}

function nodeIds(nodes: readonly FlowNode[]): string {
  return nodes.map((node) => node.id).join(', ');
}

// The structured difference in plain lines: what the comparison found, not a text diff of
// the documents. One definition — the same diffFlows the approvals review runs.
export function FlowDiffSummary({ diff }: { diff: FlowDiff }) {
  const unchanged =
    !diff.isNameChanged &&
    !diff.isDescriptionChanged &&
    !diff.isTriggerChanged &&
    diff.addedNodes.length === 0 &&
    diff.removedNodes.length === 0 &&
    diff.changedNodes.length === 0 &&
    diff.addedEdges.length === 0 &&
    diff.removedEdges.length === 0;
  if (unchanged) {
    return <p className="designer-history-diff-empty">No changes between these two documents.</p>;
  }
  return (
    <div className="designer-history-diff">
      {diff.isNameChanged ? (
        <p>
          <span className="designer-history-diff-key">name</span> {diff.name.before ?? '(none)'} →{' '}
          {diff.name.after}
        </p>
      ) : null}
      {diff.isDescriptionChanged ? (
        <p>
          <span className="designer-history-diff-key">description</span>{' '}
          {diff.description.before ?? '(none)'} → {diff.description.after ?? '(none)'}
        </p>
      ) : null}
      {diff.isTriggerChanged ? (
        <p>
          <span className="designer-history-diff-key">trigger</span>{' '}
          {diff.trigger.before === undefined ? '(none)' : triggerSummary(diff.trigger.before)} →{' '}
          {triggerSummary(diff.trigger.after)}
        </p>
      ) : null}
      {diff.addedNodes.length > 0 ? (
        <p>
          <span className="designer-history-diff-key">adds nodes</span> {nodeIds(diff.addedNodes)}
        </p>
      ) : null}
      {diff.removedNodes.length > 0 ? (
        <p>
          <span className="designer-history-diff-key">removes nodes</span>{' '}
          {nodeIds(diff.removedNodes)}
        </p>
      ) : null}
      {diff.changedNodes.length > 0 ? (
        <p>
          <span className="designer-history-diff-key">changes nodes</span>{' '}
          {diff.changedNodes.map((change) => change.id).join(', ')}
        </p>
      ) : null}
      {diff.addedEdges.length > 0 ? (
        <p>
          <span className="designer-history-diff-key">adds edges</span>{' '}
          {diff.addedEdges.map(edgeSpan).join(', ')}
        </p>
      ) : null}
      {diff.removedEdges.length > 0 ? (
        <p>
          <span className="designer-history-diff-key">removes edges</span>{' '}
          {diff.removedEdges.map(edgeSpan).join(', ')}
        </p>
      ) : null}
    </div>
  );
}
