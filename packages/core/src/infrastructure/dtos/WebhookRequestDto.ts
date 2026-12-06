/**
 * One inbound http call, parsed at the socket boundary and ready for edge validation.
 * The body is the raw read text: `undefined` when the call carried no body or the body
 * was refused as oversized.
 */
export interface WebhookRequestDto {
  readonly method: string;
  readonly path: string;
  // Repeated query params collapse to the first value, so one name carries one value.
  readonly query: Record<string, string>;
  // Header keys arrive lower-cased, as node:http normalises them; repeats keep the first.
  readonly headers: Record<string, string>;
  readonly body: string | undefined;
  readonly bodyTooLarge: boolean;
}
