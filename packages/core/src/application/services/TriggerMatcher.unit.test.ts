import type { Flow, Trigger } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import type { Fact } from '../../domain/Fact';
import type {
  AppendFlowRevisionInput,
  FlowHead,
  FlowHeadFilter,
  FlowRevision,
  FlowStorePort,
  SetFlowHeadInput,
} from '../ports/adapters/FlowStorePort';
import { TriggerMatcher } from './TriggerMatcher';

class FakeFlowStore implements FlowStorePort {
  readonly heads = new Map<string, FlowHead>();
  readonly revisions = new Map<string, FlowRevision>();

  async appendRevision(_input: AppendFlowRevisionInput): Promise<FlowRevision> {
    throw new Error('unused');
  }

  async setHead(_input: SetFlowHeadInput): Promise<FlowHead> {
    throw new Error('unused');
  }

  async findHead(flowId: string): Promise<FlowHead | undefined> {
    return this.heads.get(flowId);
  }

  async listHeads(filter?: FlowHeadFilter): Promise<FlowHead[]> {
    const heads = [...this.heads.values()];
    return filter?.status ? heads.filter((head) => head.status === filter.status) : heads;
  }

  async getRevision(revisionId: string): Promise<FlowRevision | undefined> {
    return this.revisions.get(revisionId);
  }

  async listRevisions(_flowId: string): Promise<FlowRevision[]> {
    throw new Error('unused');
  }

  async markRevisionSpent(_revisionId: string): Promise<void> {
    throw new Error('unused');
  }

  async isRevisionSpent(_revisionId: string): Promise<boolean> {
    throw new Error('unused');
  }
}

const fact = (type: string, payload: unknown = {}): Fact => ({
  id: 'fact-1',
  seq: 1,
  time: '2026-12-06T00:00:00.000Z',
  type,
  source: 'system',
  traceId: 'trace-1',
  payload,
});

const store = (): FakeFlowStore => new FakeFlowStore();

const addFlow = (
  target: FakeFlowStore,
  flowId: string,
  trigger: Trigger,
  status: 'active' | 'proposed' | 'inactive' = 'active',
): FlowRevision => {
  const content: Flow = {
    id: flowId,
    name: flowId,
    trigger,
    nodes: [],
    edges: [],
  };
  const revision: FlowRevision = {
    revisionId: `rev-${flowId}`,
    flowId,
    content,
    status: status === 'proposed' ? 'proposed' : 'active',
    author: 'human',
    createdAt: '2026-12-06T00:00:00.000Z',
  };
  target.revisions.set(revision.revisionId, revision);
  target.heads.set(flowId, { flowId, revisionId: revision.revisionId, status });
  return revision;
};

describe('TriggerMatcher', () => {
  it('matches an active flow whose event trigger names the fact type', async () => {
    const flows = store();
    addFlow(flows, 'sensor.alert', { kind: 'event', type: 'sensor.temp.threshold' });
    const matches = await new TriggerMatcher({ store: flows }).matchFact(
      fact('sensor.temp.threshold'),
    );
    expect(matches).toEqual([{ flowId: 'sensor.alert', revisionId: 'rev-sensor.alert' }]);
  });

  it('matches a pattern trigger against a concrete fact type', async () => {
    const flows = store();
    addFlow(flows, 'system.watcher', { kind: 'event', type: 'system.*' });
    const matches = await new TriggerMatcher({ store: flows }).matchFact(fact('system.ping'));
    expect(matches).toHaveLength(1);
  });

  it('returns every matching flow because fan-out is by emission', async () => {
    const flows = store();
    addFlow(flows, 'flow.a', { kind: 'event', type: 'sensor.temp.threshold' });
    addFlow(flows, 'flow.b', { kind: 'event', type: 'sensor.*' });
    const matches = await new TriggerMatcher({ store: flows }).matchFact(
      fact('sensor.temp.threshold'),
    );
    expect(matches.map((match) => match.flowId)).toEqual(['flow.a', 'flow.b']);
  });

  it('ignores heads that are not active', async () => {
    const flows = store();
    addFlow(flows, 'pending', { kind: 'event', type: 'sensor.temp.threshold' }, 'proposed');
    addFlow(flows, 'off', { kind: 'event', type: 'sensor.temp.threshold' }, 'inactive');
    const matches = await new TriggerMatcher({ store: flows }).matchFact(
      fact('sensor.temp.threshold'),
    );
    expect(matches).toEqual([]);
  });

  it('ignores triggers of other kinds', async () => {
    const flows = store();
    addFlow(flows, 'web', { kind: 'http', method: 'POST', path: '/hooks/x' });
    addFlow(flows, 'clock', { kind: 'cron', cron: '*/5 * * * *' });
    addFlow(flows, 'hand', { kind: 'manual' });
    const matches = await new TriggerMatcher({ store: flows }).matchFact(fact('sensor.ping'));
    expect(matches).toEqual([]);
  });

  it('applies a payload filter entry by entry', async () => {
    const flows = store();
    addFlow(flows, 'errors.only', { kind: 'event', type: 'app.noisy', filter: { level: 'error' } });
    const matcher = new TriggerMatcher({ store: flows });
    expect(await matcher.matchFact(fact('app.noisy', { level: 'error', extra: 1 }))).toHaveLength(
      1,
    );
    expect(await matcher.matchFact(fact('app.noisy', { level: 'warn' }))).toEqual([]);
    expect(await matcher.matchFact(fact('app.noisy'))).toEqual([]);
  });

  it('matches nested payload filters partially', async () => {
    const flows = store();
    addFlow(flows, 'nested', {
      kind: 'event',
      type: 'app.noisy',
      filter: { meta: { source: 'sensor' } },
    });
    const matcher = new TriggerMatcher({ store: flows });
    const matched = await matcher.matchFact(
      fact('app.noisy', { meta: { source: 'sensor', extra: true } }),
    );
    expect(matched).toHaveLength(1);
    expect(await matcher.matchFact(fact('app.noisy', { meta: { source: 'other' } }))).toEqual([]);
  });

  it('treats filter arrays as subset requirements', async () => {
    const flows = store();
    addFlow(flows, 'tagged', { kind: 'event', type: 'app.noisy', filter: { tags: ['a'] } });
    const matcher = new TriggerMatcher({ store: flows });
    expect(await matcher.matchFact(fact('app.noisy', { tags: ['a', 'b'] }))).toHaveLength(1);
    expect(await matcher.matchFact(fact('app.noisy', { tags: ['b'] }))).toEqual([]);
  });

  it('matches any payload when the trigger declares no filter', async () => {
    const flows = store();
    addFlow(flows, 'any', { kind: 'event', type: 'app.noisy' });
    const matches = await new TriggerMatcher({ store: flows }).matchFact(
      fact('app.noisy', { anything: [1, 2] }),
    );
    expect(matches).toHaveLength(1);
  });
});
