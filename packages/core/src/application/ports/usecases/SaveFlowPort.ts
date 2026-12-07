import type { ApprovalOrigin } from '../../../domain/ApprovalRequest';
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
  /** The caller's identity; an agent origin turns the proposed save into a pending approval. */
  readonly origin?: ApprovalOrigin | undefined;
}

export type SaveFlowResult =
  | {
      readonly status: 'saved';
      readonly revision: FlowRevision;
      readonly head: FlowHead;
      /** Set when the class map gated the activation: the pending approval a human decides. */
      readonly approvalId?: string | undefined;
      readonly expiresAt?: string | undefined;
    }
  | { readonly status: 'noop'; readonly revision: FlowRevision; readonly head: FlowHead }
  | { readonly status: 'rejected'; readonly reason: string };
