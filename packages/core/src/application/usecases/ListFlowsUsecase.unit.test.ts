import { describe, expect, it } from 'vitest';
import type { Flow } from '@anvil/sdk';
import type {
  AppendFlowRevisionInput,
  FlowHead,
  FlowRevision,
  FlowStorePort,
  SetFlowHeadInput,
} from '../ports/adapters/FlowStorePort';
import { ListFlowsUsecase } from './ListFlowsUsecase';

const flowAt = (id: string, name: string, triggerKind: Flow['trigger']['kind']): Flow => ({
  id,
  name,
  trigger: { kind: triggerKind } as Flow['trigger'],
  nodes: [],
  edges: [],
});

class StubFlowStore implements FlowStorePort {
  readonly heads: FlowHead[];
  readonly revisions: Map<string, FlowRevision>;

  constructor(heads: FlowHead[], revisions: FlowRevision[]) {
    this.heads = heads;
    this.revisions = new Map(revisions.map((revision) => [revision.revisionId, revision]));
  }

  async appendRevision(_input: AppendFlowRevisionInput): Promise<FlowRevision> {
    throw new Error('the list path never appends');
  }

  async setHead(_input: SetFlowHeadInput): Promise<FlowHead> {
    throw new Error('the list path never moves a head');
  }

  async findHead(_flowId: string): Promise<FlowHead | undefined> {
    throw new Error('the list path never looks up one head');
  }

  async listHeads(): Promise<FlowHead[]> {
    return this.heads;
  }

  async getRevision(revisionId: string): Promise<FlowRevision | undefined> {
    return this.revisions.get(revisionId);
  }

  async listRevisions(flowId: string): Promise<FlowRevision[]> {
    return [...this.revisions.values()].filter((revision) => revision.flowId === flowId);
  }

  async markRevisionSpent(_revisionId: string): Promise<void> {
    throw new Error('the list path never spends a revision');
  }

  async isRevisionSpent(_revisionId: string): Promise<boolean> {
    throw new Error('the list path never checks spent');
  }
}

const revisionFor = (
  revisionId: string,
  flow: Flow,
  status: FlowRevision['status'],
): FlowRevision => ({
  revisionId,
  flowId: flow.id,
  content: flow,
  status,
  author: 'human',
  createdAt: '2026-12-06T00:00:00.000Z',
});

describe('ListFlowsUsecase', () => {
  it('describes each head by its revision name and trigger kind', async () => {
    const saved = flowAt('demo.flow', 'Demo flow', 'manual');
    const proposed = flowAt('agent.flow', 'Agent flow', 'event');
    const store = new StubFlowStore(
      [
        { flowId: 'demo.flow', revisionId: 'rev-1', status: 'active' },
        { flowId: 'agent.flow', revisionId: 'rev-2', status: 'proposed' },
      ],
      [revisionFor('rev-1', saved, 'active'), revisionFor('rev-2', proposed, 'proposed')],
    );
    const result = await new ListFlowsUsecase({ store }).listFlows();
    expect(result.flows).toEqual([
      {
        flowId: 'demo.flow',
        name: 'Demo flow',
        status: 'active',
        triggerKind: 'manual',
        headRevisionId: 'rev-1',
        activeRevisionId: 'rev-1',
      },
      {
        flowId: 'agent.flow',
        name: 'Agent flow',
        status: 'proposed',
        triggerKind: 'event',
        headRevisionId: 'rev-2',
        activeRevisionId: undefined,
      },
    ]);
  });

  it("lists a flow's description from its head revision", async () => {
    const described = { ...flowAt('demo.flow', 'Demo flow', 'manual'), description: 'Digest' };
    const store = new StubFlowStore(
      [{ flowId: 'demo.flow', revisionId: 'rev-1', status: 'active' }],
      [revisionFor('rev-1', described, 'active')],
    );
    const [listed] = (await new ListFlowsUsecase({ store }).listFlows()).flows;
    expect(listed?.description).toBe('Digest');
  });

  it('names the newest active revision behind a proposed head', async () => {
    const first = flowAt('demo.flow', 'Demo flow', 'manual');
    const second = { ...first, name: 'Demo flow v2' };
    const proposed = { ...second, name: 'Agent draft' };
    const store = new StubFlowStore(
      [{ flowId: 'demo.flow', revisionId: 'rev-3', status: 'proposed' }],
      [
        revisionFor('rev-1', first, 'active'),
        revisionFor('rev-2', second, 'active'),
        revisionFor('rev-3', proposed, 'proposed'),
      ],
    );
    const result = await new ListFlowsUsecase({ store }).listFlows();
    expect(result.flows[0]).toMatchObject({ status: 'proposed', activeRevisionId: 'rev-2' });
  });

  it('skips a head whose revision is missing instead of failing the list', async () => {
    const saved = flowAt('demo.flow', 'Demo flow', 'manual');
    const store = new StubFlowStore(
      [
        { flowId: 'ghost.flow', revisionId: 'rev-ghost', status: 'active' },
        { flowId: 'demo.flow', revisionId: 'rev-1', status: 'active' },
      ],
      [revisionFor('rev-1', saved, 'active')],
    );
    const result = await new ListFlowsUsecase({ store }).listFlows();
    expect(result.flows.map((flow) => flow.flowId)).toEqual(['demo.flow']);
  });
});
