import type { FlowHeadStatus } from '../adapters/FlowStorePort';

/** One flow as a list shows it: identity, description, head status, trigger kind. */
export interface FlowListing {
  readonly flowId: string;
  readonly name: string;
  readonly description?: string | undefined;
  readonly status: FlowHeadStatus;
  readonly triggerKind: string;
  /** The document the engine runs today; undefined while the flow has never been active. */
  readonly activeRevisionId?: string | undefined;
  /** The head's own revision — the document a designer opens; a proposal points at itself. */
  readonly headRevisionId: string;
}

export interface ListFlowsResult {
  readonly flows: readonly FlowListing[];
}

/** The flows the store holds, each described by its head revision. */
export interface ListFlowsPort {
  listFlows(): Promise<ListFlowsResult>;
}
