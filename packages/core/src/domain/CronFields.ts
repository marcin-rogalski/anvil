/**
 * The cron format's field bounds, second first. A five-field expression (minute
 * granularity) uses the table without its first row.
 */
export const CRON_FIELD_BOUNDS: readonly (readonly [number, number])[] = [
  [0, 59], // second
  [0, 59], // minute
  [0, 23], // hour
  [1, 31], // day of month
  [1, 12], // month
  [0, 7], // day of week
];
