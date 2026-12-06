/** Fires one schedule's flow through the fact path — the same path a tick takes. */
export interface RunScheduleNowPort {
  runScheduleNow(input: RunScheduleNowInput): Promise<RunScheduleNowResult>;
}

export interface RunScheduleNowInput {
  readonly flowId: string;
  readonly traceId?: string | undefined;
}

export type RunScheduleNowResult =
  | { readonly status: 'fired'; readonly flowId: string; readonly revisionId: string }
  | { readonly status: 'rejected'; readonly reason: string };
