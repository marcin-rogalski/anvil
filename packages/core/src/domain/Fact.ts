export type FactPriority = 'critical' | 'normal' | 'low';

export interface Fact {
  readonly id: string;
  readonly seq: number;
  readonly time: string;
  readonly type: string;
  readonly source: string;
  readonly traceId: string;
  readonly spanId?: string | undefined;
  readonly parentSpanId?: string | undefined;
  readonly priority?: FactPriority | undefined;
  readonly payload: unknown;
}
