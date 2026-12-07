import type { FactDto } from '@anvil/sdk';

function payloadField(fact: FactDto, key: string): string | undefined {
  const payload = fact.payload;
  if (typeof payload !== 'object' || payload === null) return undefined;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function factFlowId(fact: FactDto): string | undefined {
  return payloadField(fact, 'flowId');
}

// The status line a fact earns while its run is live; a fact that says nothing about the
// run's progress earns none, and the previous line stays.
export function runStatusLine(fact: FactDto): string | undefined {
  const nodeId = payloadField(fact, 'nodeId');
  switch (fact.type) {
    case 'flow.run.started':
      return 'run started';
    case 'node.started':
      return nodeId === undefined ? 'a node started' : `running ${nodeId}`;
    case 'node.finished':
      return nodeId === undefined ? 'a node finished' : `finished ${nodeId}`;
    case 'node.failed': {
      const error = payloadField(fact, 'error');
      const where = nodeId === undefined ? 'a node' : `node "${nodeId}"`;
      return error === undefined ? `${where} failed` : `${where} failed: ${error}`;
    }
    case 'flow.run.completed':
      return 'run completed';
    case 'flow.run.failed': {
      const error = payloadField(fact, 'error');
      const where = nodeId === undefined ? 'run failed' : `run failed at "${nodeId}"`;
      return error === undefined ? where : `${where}: ${error}`;
    }
    case 'flow.run.cancelled': {
      const reason = payloadField(fact, 'reason');
      return reason === undefined ? 'run cancelled' : `run cancelled: ${reason}`;
    }
    default:
      return undefined;
  }
}

// The designer's own words for the run's outcome, from the usecase's answer rather than
// the streamed facts: the response is the authority once it lands.
export function runOutcomeText(
  status: 'completed' | 'failed' | 'cancelled',
  error: string | undefined,
  reason: string | undefined,
): string {
  if (status === 'completed') return 'run completed';
  const detail = error ?? reason;
  return detail === undefined ? `run ${status}` : `run ${status}: ${detail}`;
}
