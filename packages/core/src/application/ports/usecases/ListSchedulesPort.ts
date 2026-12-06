/** The schedule surface's read question: which flows currently hold a schedule. */
export interface ListSchedulesPort {
  listSchedules(): Promise<ScheduleSummary[]>;
}

export interface ScheduleSummary {
  readonly flowId: string;
  readonly revisionId: string;
  readonly kind: 'cron' | 'once';
  // The cron expression or the once instant, per kind.
  readonly expression: string;
  readonly tz: string | undefined;
  readonly spent: boolean;
}
