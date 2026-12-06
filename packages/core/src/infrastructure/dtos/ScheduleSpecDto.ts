/**
 * One schedule registration — the timer's whole vocabulary. A driving adapter derives it
 * from a flow's cron or once trigger; the scheduler never sees the flow.
 */
export type ScheduleSpecDto =
  | { readonly kind: 'cron'; readonly cron: string; readonly tz?: string | undefined }
  | { readonly kind: 'once'; readonly once: string; readonly tz?: string | undefined };
