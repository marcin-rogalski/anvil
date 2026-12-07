import { useSyncExternalStore } from 'react';
import { getIpcClient } from '@anvil/sdk';
import { applyTurn, initialTurn, turnEventOf, type TurnState } from './turnTracking';

export interface TurnSnapshot {
  readonly turn: TurnState;
  // Undefined while the turn came from elsewhere: then it shows in whichever thread is open.
  readonly turnThreadId: string | undefined;
}

// The turn outlives the view: leaving the chat surface mid-stream must not drop the
// reply or its stop button, so the state, the log subscriptions and the stream
// attachment live here, outside any component.
let snapshot: TurnSnapshot = { turn: initialTurn(), turnThreadId: undefined };
let attachedStreamId: string | undefined;
let isFollowing = false;
const listeners = new Set<() => void>();

function publish(): void {
  for (const listener of listeners) listener();
}

function setTurn(turn: TurnState): void {
  snapshot = { ...snapshot, turn };
  followStream(turn.streamId);
  publish();
}

// The store attaches the stream itself and keeps it attached until the turn closes, so
// chunks keep arriving while no view is mounted.
function followStream(nextStreamId: string | undefined): void {
  if (nextStreamId === attachedStreamId) return;
  const client = getIpcClient();
  if (attachedStreamId !== undefined)
    void client.invoke('streams.detach', { streamId: attachedStreamId });
  attachedStreamId = nextStreamId;
  if (nextStreamId !== undefined) void client.invoke('streams.attach', { streamId: nextStreamId });
}

function startFollowing(): void {
  if (isFollowing) return;
  isFollowing = true;
  const client = getIpcClient();
  client.on('facts.appended', ({ fact }) => {
    const event = turnEventOf(fact);
    if (event === undefined) return;
    const next = applyTurn(snapshot.turn, event);
    if (next !== snapshot.turn) setTurn(next);
  });
  client.on('streams.chunk', ({ streamId, chunks }) => {
    const next = applyTurn(snapshot.turn, { kind: 'chunks', streamId, text: chunks.join('') });
    if (next !== snapshot.turn) setTurn(next);
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  startFollowing();
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = (): TurnSnapshot => snapshot;

export function useTurn(): TurnSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function startTurn(threadId: string): void {
  snapshot = { turn: { ...initialTurn(), active: true }, turnThreadId: threadId };
  followStream(undefined);
  publish();
}

export function abandonTurn(): void {
  snapshot = { turn: initialTurn(), turnThreadId: undefined };
  followStream(undefined);
  publish();
}

export function stopTurn(): void {
  if (snapshot.turn.runId === undefined) return;
  void getIpcClient().invoke('flows.cancel', {
    runId: snapshot.turn.runId,
    reason: 'stopped from the chat view',
  });
}
