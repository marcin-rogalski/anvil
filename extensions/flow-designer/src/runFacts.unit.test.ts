import { describe, expect, it } from 'vitest';
import type { FactDto } from '@anvil/sdk';
import { factFlowId, runOutcomeText, runStatusLine } from './runFacts';

const factAt = (overrides: Partial<FactDto> & { type: string }): FactDto => ({
  id: 'fact-1',
  seq: 1,
  time: '2026-12-07T10:00:00.000Z',
  source: 'test',
  traceId: 'trace-1',
  payload: {},
  ...overrides,
});

describe('factFlowId', () => {
  it('reads the flow pointer from a fact payload, and nothing from a malformed one', () => {
    expect(factFlowId(factAt({ type: 'flow.run.started', payload: { flowId: 'demo.flow' } }))).toBe(
      'demo.flow',
    );
    expect(factFlowId(factAt({ type: 'node.started', payload: { nodeId: 'a' } }))).toBeUndefined();
    expect(
      factFlowId(factAt({ type: 'flow.run.started', payload: 'not-an-object' })),
    ).toBeUndefined();
    expect(
      factFlowId(factAt({ type: 'flow.run.started', payload: { flowId: '' } })),
    ).toBeUndefined();
  });
});

describe('runStatusLine', () => {
  it('names the node a run is working on', () => {
    expect(
      runStatusLine(
        factAt({
          type: 'node.started',
          payload: { runId: 'r', nodeId: 'echo', capabilityId: 'demo.echo' },
        }),
      ),
    ).toBe('running echo');
    expect(runStatusLine(factAt({ type: 'node.finished', payload: { nodeId: 'echo' } }))).toBe(
      'finished echo',
    );
  });

  it('carries the failure detail the fact names', () => {
    expect(
      runStatusLine(factAt({ type: 'node.failed', payload: { nodeId: 'echo', error: 'boom' } })),
    ).toBe('node "echo" failed: boom');
    expect(runStatusLine(factAt({ type: 'node.failed', payload: {} }))).toBe('a node failed');
    expect(
      runStatusLine(
        factAt({
          type: 'flow.run.failed',
          payload: { flowId: 'f', nodeId: 'echo', error: 'boom' },
        }),
      ),
    ).toBe('run failed at "echo": boom');
    expect(
      runStatusLine(factAt({ type: 'flow.run.cancelled', payload: { reason: 'user asked' } })),
    ).toBe('run cancelled: user asked');
  });

  it('reports the run boundaries and stays silent about everything else', () => {
    expect(runStatusLine(factAt({ type: 'flow.run.started', payload: { flowId: 'f' } }))).toBe(
      'run started',
    );
    expect(runStatusLine(factAt({ type: 'flow.run.completed', payload: {} }))).toBe(
      'run completed',
    );
    expect(runStatusLine(factAt({ type: 'flow.saved', payload: {} }))).toBeUndefined();
    expect(runStatusLine(factAt({ type: 'facts.appended', payload: {} }))).toBeUndefined();
  });
});

describe('runOutcomeText', () => {
  it('says what the run became, with the detail the answer carried', () => {
    expect(runOutcomeText('completed', undefined, undefined)).toBe('run completed');
    expect(runOutcomeText('failed', 'boom', undefined)).toBe('run failed: boom');
    expect(runOutcomeText('failed', undefined, undefined)).toBe('run failed');
    expect(runOutcomeText('cancelled', undefined, 'user asked')).toBe('run cancelled: user asked');
  });
});
