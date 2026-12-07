import type { FactDto } from '@anvil/sdk';

export interface TurnState {
  readonly active: boolean;
  // Run ids wait for the reply stream to name their trace: a concurrent run must not
  // borrow this turn's stop button.
  readonly runsByTrace: Readonly<Record<string, string>>;
  readonly runId: string | undefined;
  readonly streamId: string | undefined;
  readonly traceId: string | undefined;
  readonly text: string;
  readonly outcome: 'completed' | 'aborted' | 'failed' | undefined;
  readonly error: string | undefined;
}

export function initialTurn(): TurnState {
  return {
    active: false,
    runsByTrace: {},
    runId: undefined,
    streamId: undefined,
    traceId: undefined,
    text: '',
    outcome: undefined,
    error: undefined,
  };
}

export type TurnEvent =
  | { readonly kind: 'runStarted'; readonly traceId: string; readonly runId: string }
  | {
      readonly kind: 'streamStarted';
      readonly traceId: string;
      readonly streamId: string;
    }
  | { readonly kind: 'chunks'; readonly streamId: string; readonly text: string }
  | { readonly kind: 'completed' }
  | {
      readonly kind: 'terminal';
      readonly outcome: 'aborted' | 'failed';
      readonly error: string | undefined;
    };

export function applyTurn(state: TurnState, event: TurnEvent): TurnState {
  switch (event.kind) {
    case 'runStarted':
      if (!state.active || state.runId !== undefined) return state;
      return { ...state, runsByTrace: { ...state.runsByTrace, [event.traceId]: event.runId } };
    case 'streamStarted': {
      if (!state.active || state.streamId !== undefined) return state;
      return {
        ...state,
        streamId: event.streamId,
        traceId: event.traceId,
        runId: state.runsByTrace[event.traceId],
      };
    }
    case 'chunks':
      if (state.streamId !== event.streamId || event.text === '') return state;
      return { ...state, text: state.text + event.text };
    case 'completed':
      if (!state.active) return state;
      return {
        ...state,
        active: false,
        outcome: 'completed',
        streamId: undefined,
        runsByTrace: {},
      };
    case 'terminal':
      if (!state.active) return state;
      return {
        ...state,
        active: false,
        outcome: event.outcome,
        error: event.error,
        streamId: undefined,
        runsByTrace: {},
      };
  }
}

function payloadRecord(payload: unknown): Record<string, unknown> | undefined {
  return typeof payload === 'object' && payload !== null
    ? (payload as Record<string, unknown>)
    : undefined;
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// The turn's identity arrives as facts: the run opens, the reply stream opens under the
// run's trace, and a terminal fact closes it.
export function turnEventOf(fact: FactDto): TurnEvent | undefined {
  const payload = payloadRecord(fact.payload);
  if (payload === undefined) return undefined;
  if (fact.type === 'flow.run.started') {
    const runId = textOf(payload.runId);
    return runId === undefined ? undefined : { kind: 'runStarted', traceId: fact.traceId, runId };
  }
  if (fact.type === 'stream.started') {
    if (payload.kind !== 'reply') return undefined;
    const streamId = textOf(payload.streamId);
    return streamId === undefined
      ? undefined
      : { kind: 'streamStarted', traceId: fact.traceId, streamId };
  }
  if (fact.type === 'reply.completed') return { kind: 'completed' };
  if (fact.type === 'stream.aborted') {
    return { kind: 'terminal', outcome: 'aborted', error: textOf(payload.reason) };
  }
  if (fact.type === 'stream.failed') {
    return {
      kind: 'terminal',
      outcome: 'failed',
      error: textOf(payload.error) ?? textOf(payload.reason),
    };
  }
  return undefined;
}
