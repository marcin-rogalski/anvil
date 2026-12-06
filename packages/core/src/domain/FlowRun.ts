export type FlowRunStatus = 'running' | 'completed' | 'failed' | 'cancelled';

export interface FlowRun {
  readonly runId: string;
  readonly traceId: string;
  readonly flowId: string;
  readonly revisionId: string;
  readonly status: FlowRunStatus;
  readonly startedAt: string;
}
