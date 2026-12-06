import type { Fact } from '../../../domain/Fact';
import type { FlowRun } from '../../../domain/FlowRun';

/**
 * Starts a run of the flow's active head revision and awaits its terminal state. The
 * triggering fact rides along for `$fact` bindings; manual runs carry none.
 */
export interface StartFlowRunPort {
  startFlowRun(input: StartFlowRunInput): Promise<StartFlowRunResult>;
}

export interface StartFlowRunInput {
  readonly flowId: string;
  readonly fact?: Fact | undefined;
}

export type StartFlowRunResult =
  | { readonly status: 'completed'; readonly run: FlowRun }
  | { readonly status: 'failed'; readonly run: FlowRun; readonly error: string }
  | { readonly status: 'cancelled'; readonly run: FlowRun }
  | { readonly status: 'rejected'; readonly reason: string };
