export interface BusFilter {
  readonly topic?: string | undefined;
  readonly types?: readonly string[] | undefined;
  readonly sources?: readonly string[] | undefined;
  readonly traceId?: string | undefined;
}
