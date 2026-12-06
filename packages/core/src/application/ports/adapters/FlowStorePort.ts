import type { Flow } from '@anvil/sdk';

/** The flow store: immutable content-addressed revisions behind a mutable head pointer. */
export interface FlowStorePort {
  appendRevision(input: AppendFlowRevisionInput): Promise<FlowRevision>;
  setHead(input: SetFlowHeadInput): Promise<FlowHead>;
  findHead(flowId: string): Promise<FlowHead | undefined>;
  listHeads(filter?: FlowHeadFilter): Promise<FlowHead[]>;
  getRevision(revisionId: string): Promise<FlowRevision | undefined>;
  listRevisions(flowId: string): Promise<FlowRevision[]>;
}

export interface AppendFlowRevisionInput {
  readonly flow: Flow;
  readonly status: FlowRevisionStatus;
  readonly author: FlowAuthor;
}

export type FlowRevisionStatus = 'active' | 'proposed';

export type FlowHeadStatus = 'active' | 'proposed' | 'inactive';

export type FlowAuthor = 'agent' | 'human';

export interface FlowRevision {
  readonly revisionId: string;
  readonly flowId: string;
  readonly content: Flow;
  readonly status: FlowRevisionStatus;
  readonly author: FlowAuthor;
  readonly createdAt: string;
}

export interface SetFlowHeadInput {
  readonly flowId: string;
  readonly revisionId: string;
  readonly status: FlowHeadStatus;
}

export interface FlowHead {
  readonly flowId: string;
  readonly revisionId: string;
  readonly status: FlowHeadStatus;
}

export interface FlowHeadFilter {
  readonly status?: FlowHeadStatus | undefined;
}
