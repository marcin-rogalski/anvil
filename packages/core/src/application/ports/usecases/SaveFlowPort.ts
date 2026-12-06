import type { FlowAuthor, FlowHead, FlowRevision } from '../adapters/FlowStorePort';

/**
 * Saves a flow document as a revision. Agent-authored saves land as `proposed`;
 * content already at the head is a no-op that returns the existing head.
 */
export interface SaveFlowPort {
  saveFlow(input: SaveFlowInput): Promise<SaveFlowResult>;
}

export interface SaveFlowInput {
  readonly flow: unknown;
  readonly author: FlowAuthor;
  readonly traceId: string;
}

export type SaveFlowResult =
  | { readonly status: 'saved'; readonly revision: FlowRevision; readonly head: FlowHead }
  | { readonly status: 'noop'; readonly revision: FlowRevision; readonly head: FlowHead }
  | { readonly status: 'rejected'; readonly reason: string };
