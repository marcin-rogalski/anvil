import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_PREFERENCES } from '../../domain/AppPreferences';
import type { ApprovalOrigin, ApprovalRequest } from '../../domain/ApprovalRequest';
import {
  DEFAULT_OPERATION_CLASS_MAP,
  type OperationClassMap,
} from '../../domain/OperationClassMap';
import type { Fact } from '../../domain/Fact';
import type { ApprovalConfigPort } from '../ports/adapters/ApprovalConfigPort';
import type { ApprovalRequestStorePort } from '../ports/adapters/ApprovalRequestStorePort';
import type { CapabilityRegistryPort } from '../ports/adapters/CapabilityRegistryPort';
import type {
  AppendFlowRevisionInput,
  FlowHead,
  FlowRevision,
  FlowStorePort,
  SetFlowHeadInput,
} from '../ports/adapters/FlowStorePort';
import type { GetAppPreferencesPort } from '../ports/usecases/GetAppPreferencesPort';
import type { RecordEventInput, RecordEventPort } from '../ports/usecases/RecordEventPort';
import { ApprovalGateService } from '../services/ApprovalGateService';
import { EventBus } from '../services/EventBus';
import { FlowGraphService } from '../services/FlowGraphService';
import { SaveFlowUsecase } from './SaveFlowUsecase';

const agent: ApprovalOrigin = { kind: 'agent', agentId: 'agent-x' };

const flow = {
  id: 'demo.flow',
  name: 'Demo',
  trigger: { kind: 'manual' as const },
  nodes: [],
  edges: [],
};

function setup(classes: OperationClassMap = DEFAULT_OPERATION_CLASS_MAP) {
  // The real store is content-addressed; the fake has to be too, or a re-save of the
  // same document never lands on the head it already is and the noop path goes untested.
  const revisions: FlowRevision[] = [];
  const heads = new Map<string, FlowHead>();
  const store: FlowStorePort = {
    async appendRevision(input: AppendFlowRevisionInput): Promise<FlowRevision> {
      const digest = createHash('sha256')
        .update(JSON.stringify(input.flow))
        .digest('hex')
        .slice(0, 12);
      const revision: FlowRevision = {
        revisionId: `rev-${digest}`,
        flowId: input.flow.id,
        content: input.flow,
        status: input.status,
        author: input.author,
        createdAt: '2026-12-07T10:00:00.000Z',
      };
      revisions.push(revision);
      return revision;
    },
    async setHead(input: SetFlowHeadInput): Promise<FlowHead> {
      const head: FlowHead = {
        flowId: input.flowId,
        revisionId: input.revisionId,
        status: input.status,
      };
      heads.set(input.flowId, head);
      return head;
    },
    async findHead(flowId: string): Promise<FlowHead | undefined> {
      return heads.get(flowId);
    },
    async listHeads(): Promise<FlowHead[]> {
      return [...heads.values()];
    },
    async getRevision(revisionId: string): Promise<FlowRevision | undefined> {
      return revisions.find((revision) => revision.revisionId === revisionId);
    },
    async listRevisions(): Promise<FlowRevision[]> {
      return revisions;
    },
    async markRevisionSpent(): Promise<void> {},
    async isRevisionSpent(): Promise<boolean> {
      return false;
    },
  };
  const registry: CapabilityRegistryPort = {
    register(): void {},
    unregister(): void {},
    get(): undefined {
      return undefined;
    },
    list(): [] {
      return [];
    },
  };
  const saved: ApprovalRequest[] = [];
  const requests: ApprovalRequestStorePort = {
    async save(request: ApprovalRequest): Promise<void> {
      saved.push(request);
    },
    async find(approvalId: string): Promise<ApprovalRequest | undefined> {
      return saved.filter((request) => request.id === approvalId).at(-1);
    },
    async listPending(): Promise<ApprovalRequest[]> {
      return saved.filter((request) => request.status === 'pending');
    },
  };
  const config: ApprovalConfigPort = {
    async getOperationClasses(): Promise<OperationClassMap> {
      return classes;
    },
    async saveOperationClasses(): Promise<void> {},
  };
  let seq = 0;
  const recordEvent: RecordEventPort = {
    async recordEvent(input: RecordEventInput): Promise<{ status: 'recorded'; fact: Fact }> {
      seq += 1;
      const fact: Fact = {
        id: `fact-${seq}`,
        seq,
        time: input.time ?? new Date().toISOString(),
        type: input.type,
        source: input.source,
        traceId: input.traceId,
        priority: input.priority,
        payload: input.payload,
      };
      return { status: 'recorded', fact };
    },
  };
  const preferences: GetAppPreferencesPort = {
    async getAppPreferences() {
      return { ...DEFAULT_APP_PREFERENCES, approvalExpiryMinutes: 60 };
    },
  };
  const gate = new ApprovalGateService({
    config,
    requests,
    bus: new EventBus(recordEvent),
    preferences,
  });
  const usecase = new SaveFlowUsecase({
    store,
    graph: new FlowGraphService({ registry }),
    bus: new EventBus(recordEvent),
    gate,
  });
  return { usecase, saved, revisions, heads };
}

describe('SaveFlowUsecase', () => {
  it('writes a human save to the active head and proposes nothing', async () => {
    const { usecase, saved, heads } = setup();
    const result = await usecase.saveFlow({ flow, author: 'human', traceId: 't-1' });
    expect(result.status).toBe('saved');
    expect(heads.get('demo.flow')?.status).toBe('active');
    expect(saved).toHaveLength(0);
  });

  it('turns an agent save into a proposed head plus a pending activation approval', async () => {
    const { usecase, saved, revisions } = setup();
    const result = await usecase.saveFlow({
      flow,
      author: 'agent',
      origin: agent,
      traceId: 't-2',
    });
    if (result.status !== 'saved') {
      throw new Error(`expected the agent save to land, got "${result.status}"`);
    }
    expect(result.approvalId).toBeDefined();
    expect(result.expiresAt).toBeDefined();
    expect(saved).toHaveLength(1);
    const approval = saved[0];
    expect(approval?.status).toBe('pending');
    expect(approval?.subject).toEqual({
      kind: 'flowRevision',
      flowId: 'demo.flow',
      revisionId: revisions[0]?.revisionId,
    });
    expect(approval?.origin).toEqual(agent);
    expect(approval?.payloadSnapshot).toEqual({ revisionId: revisions[0]?.revisionId });
  });

  it('proposes nothing for an agent save the class map frees', async () => {
    const { usecase, saved } = setup({ ...DEFAULT_OPERATION_CLASS_MAP, 'flow.activate': 'free' });
    const result = await usecase.saveFlow({
      flow,
      author: 'agent',
      origin: agent,
      traceId: 't-3',
    });
    if (result.status !== 'saved') {
      throw new Error(`expected the freed save to land, got "${result.status}"`);
    }
    expect(result.approvalId).toBeUndefined();
    expect(saved).toHaveLength(0);
  });

  it('proposes nothing when the origin is absent — an extension install keeps its shape', async () => {
    const { usecase, saved } = setup();
    const result = await usecase.saveFlow({
      flow,
      author: 'agent',
      extensionId: 'demo.extension',
      traceId: 't-4',
    });
    expect(result.status).toBe('saved');
    expect(saved).toHaveLength(0);
  });

  it('does not re-propose when a re-save moves nothing', async () => {
    const { usecase, saved } = setup();
    const first = await usecase.saveFlow({ flow, author: 'agent', origin: agent, traceId: 't-5' });
    const second = await usecase.saveFlow({
      flow,
      author: 'agent',
      origin: agent,
      traceId: 't-6',
    });
    if (first.status !== 'saved') {
      throw new Error(`expected the first save to land, got "${first.status}"`);
    }
    expect(first.approvalId).toBeDefined();
    expect(second.status).toBe('noop');
    expect(saved).toHaveLength(1);
  });

  it('proposes nothing when the document itself is rejected', async () => {
    const { usecase, saved, revisions } = setup();
    const result = await usecase.saveFlow({
      flow: { ...flow, id: 'not-namespaced' },
      author: 'agent',
      origin: agent,
      traceId: 't-7',
    });
    expect(result.status).toBe('rejected');
    expect(saved).toHaveLength(0);
    expect(revisions).toHaveLength(0);
  });
});
