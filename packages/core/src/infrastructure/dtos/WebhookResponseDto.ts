/**
 * The edge's answer to one call: a status, and the JSON error body refusals carry.
 */
export interface WebhookResponseDto {
  readonly status: number;
  readonly body?: string | undefined;
}
