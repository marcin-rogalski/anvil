/**
 * Fires the run's abort signal so the engine closes it as cancelled. The engine emits the
 * `flow.run.cancelled` fact; this port only reaches the signal.
 */
export interface CancelRunPort {
  cancelRun(input: CancelRunInput): Promise<CancelRunResult>;
}

export interface CancelRunInput {
  readonly runId: string;
  readonly reason?: string | undefined;
}

export type CancelRunResult =
  | { readonly status: 'cancelled' }
  | { readonly status: 'rejected'; readonly reason: string };
