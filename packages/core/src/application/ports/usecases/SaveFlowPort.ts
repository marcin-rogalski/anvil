import type { FlowAuthor, FlowHead, FlowRevision } from '../adapters/FlowStorePort';

/**
 * Saves a flow document as a revision. Agent-authored saves land as `proposed`; an
 * extension's install carries its id into the `flow.saved` fact.
 */
export interface SaveFlowPort {
  saveFlow(input: SaveFlowInput): Promise<SaveFlowResult>;
}

export interface SaveFlowInput {
  readonly flow: unknown;
  readonly author: FlowAuthor;
  readonly traceId: string;
  /** The installing extension's id; present only when an extension installs the flow. */
  readonly extensionId?: string | undefined;
}

export type SaveFlowResult =
  | { readonly status: 'saved'; readonly revision: FlowRevision; readonly head: FlowHead }
  | { readonly status: 'noop'; readonly revision: FlowRevision; readonly head: FlowHead }
  | { readonly status: 'rejected'; readonly reason: string };
