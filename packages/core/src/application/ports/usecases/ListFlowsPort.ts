import type { FlowHeadStatus } from '../adapters/FlowStorePort';

/** One flow as the settings surface shows it: identity, head status, trigger kind. */
export interface FlowListing {
  readonly flowId: string;
  readonly name: string;
  readonly status: FlowHeadStatus;
  readonly triggerKind: string;
}

export interface ListFlowsResult {
  readonly flows: readonly FlowListing[];
}

/** The flows the store holds, each described by its head revision. */
export interface ListFlowsPort {
  listFlows(): Promise<ListFlowsResult>;
}
