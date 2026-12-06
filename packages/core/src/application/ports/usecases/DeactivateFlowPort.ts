import type { FlowHead } from '../adapters/FlowStorePort';

/** Marks the flow head inactive; its trigger stops firing. History is kept. */
export interface DeactivateFlowPort {
  deactivateFlow(input: DeactivateFlowInput): Promise<DeactivateFlowResult>;
}

export interface DeactivateFlowInput {
  readonly flowId: string;
  readonly traceId: string;
}

export type DeactivateFlowResult =
  | { readonly status: 'deactivated'; readonly head: FlowHead }
  | { readonly status: 'rejected'; readonly reason: string };
