import type { Fact } from '../../../domain/Fact';

/** The one write gate into the log. Refusals come back as results, never throws. */
export interface RecordEventPort {
  recordEvent(input: RecordEventInput): Promise<RecordEventResult>;
}

export interface RecordEventInput {
  readonly type: string;
  readonly source: string;
  readonly traceId: string;
  readonly spanId?: string | undefined;
  readonly parentSpanId?: string | undefined;
  readonly priority?: Fact['priority'];
  readonly payload: unknown;
  readonly time?: string | undefined;
}

export type RecordEventResult =
  | { readonly status: 'recorded'; readonly fact: Fact }
  | {
      readonly status: 'rejected';
      readonly reason: 'unknownType' | 'unknownSource' | 'invalidPayload';
      readonly rejection: Fact;
    };
