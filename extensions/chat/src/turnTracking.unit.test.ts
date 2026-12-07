import type { FactDto } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import { applyTurn, initialTurn, turnEventOf, type TurnState } from './turnTracking';

const fact = (type: string, payload: unknown, traceId = 'trace-r'): FactDto => ({
  id: `fact-${type}`,
  seq: 1,
  time: '2026-12-07T00:00:00.000Z',
  type,
  source: 'engine',
  traceId,
  priority: 'normal',
  payload,
});

describe('turnEventOf', () => {
  it('reads the run id off the run fact', () => {
    expect(
      turnEventOf(
        fact('flow.run.started', { flowId: 'agent.turn', revisionId: 'r1', runId: 'run-1' }),
      ),
    ).toEqual({ kind: 'runStarted', traceId: 'trace-r', runId: 'run-1' });
  });

  it('names the reply stream and ignores the other kinds', () => {
    expect(turnEventOf(fact('stream.started', { streamId: 's1', kind: 'reply' }))).toEqual({
      kind: 'streamStarted',
      traceId: 'trace-r',
      streamId: 's1',
    });
    expect(turnEventOf(fact('stream.started', { streamId: 's2', kind: 'other' }))).toBeUndefined();
  });

  it('carries the reason of a terminal stream fact', () => {
    expect(turnEventOf(fact('stream.aborted', { partial: 'par', reason: 'cancelled' }))).toEqual({
      kind: 'terminal',
      outcome: 'aborted',
      error: 'cancelled',
    });
    expect(turnEventOf(fact('stream.failed', { error: 'boom', reason: 'providerError' }))).toEqual({
      kind: 'terminal',
      outcome: 'failed',
      error: 'boom',
    });
  });
});

describe('applyTurn', () => {
  it('confirms the run only through the stream trace', () => {
    let state: TurnState = { ...initialTurn(), active: true };
    state = applyTurn(state, { kind: 'runStarted', traceId: 'webhook-trace', runId: 'run-w' });
    state = applyTurn(state, { kind: 'runStarted', traceId: 'trace-r', runId: 'run-1' });
    state = applyTurn(state, { kind: 'streamStarted', traceId: 'trace-r', streamId: 's1' });

    // A webhook run opened between the chat run and its stream; the stop button still
    // belongs to the chat run.
    expect(state.runId).toBe('run-1');
    expect(state.streamId).toBe('s1');
  });

  it('appends the chunks of the active stream only', () => {
    let state: TurnState = { ...initialTurn(), active: true, streamId: 's1' };
    state = applyTurn(state, { kind: 'chunks', streamId: 's1', text: 'hel' });
    state = applyTurn(state, { kind: 'chunks', streamId: 's2', text: 'nope' });
    state = applyTurn(state, { kind: 'chunks', streamId: 's1', text: 'lo' });

    expect(state.text).toBe('hello');
  });

  it('closes on the terminal fact and keeps the partial text', () => {
    const state = applyTurn(
      { ...initialTurn(), active: true, streamId: 's1', text: 'par' },
      { kind: 'terminal', outcome: 'aborted', error: 'cancelled' },
    );

    expect(state.active).toBe(false);
    expect(state.outcome).toBe('aborted');
    expect(state.text).toBe('par');
    expect(state.streamId).toBeUndefined();
  });

  it('ignores events once the turn is closed', () => {
    const closed = { ...initialTurn(), active: false };
    const state = applyTurn(closed, { kind: 'chunks', streamId: 's1', text: 'late' });

    expect(state).toBe(closed);
  });
});
