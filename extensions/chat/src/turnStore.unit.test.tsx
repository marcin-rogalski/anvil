// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { setIpcClient } from '@anvil/sdk';
import type { FactDto } from '@anvil/sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import { abandonTurn, startTurn, stopTurn, useTurn } from './turnStore';

type EventPayload = { fact: FactDto } | { streamId: string; chunks: string[] };

// One registry for the whole file: the store subscribes once, so the fake hands out the
// same handler tables across tests and each test clears what it recorded.
const handlers = new Map<string, ((payload: EventPayload) => void)[]>();
const invoked: { channel: string; request: unknown }[] = [];

setIpcClient({
  invoke: async (channel: string, request: unknown) => {
    invoked.push({ channel, request });
    if (channel === 'streams.attach') return { status: 'attached' };
    if (channel === 'streams.detach') return { status: 'detached' };
    if (channel === 'flows.cancel') return { status: 'cancelled' };
    return {};
  },
  on: (channel: string, handler: (payload: EventPayload) => void) => {
    const table = handlers.get(channel) ?? [];
    table.push(handler);
    handlers.set(channel, table);
    return () => {
      handlers.set(
        channel,
        (handlers.get(channel) ?? []).filter((entry) => entry !== handler),
      );
    };
  },
} as unknown as Parameters<typeof setIpcClient>[0]);

function emit(channel: string, payload: EventPayload): void {
  for (const handler of handlers.get(channel) ?? []) handler(payload);
}

let factSeq = 0;
function fact(type: string, payload: unknown, traceId = 'trace-1'): FactDto {
  factSeq += 1;
  return {
    id: `fact-${factSeq}`,
    seq: factSeq,
    time: new Date(1730000000000 + factSeq).toISOString(),
    type,
    source: 'test',
    traceId,
    payload,
  };
}

function Probe() {
  const { turn, turnThreadId } = useTurn();
  return (
    <pre data-testid="turn">
      {JSON.stringify({
        active: turn.active,
        text: turn.text,
        streamId: turn.streamId ?? null,
        runId: turn.runId ?? null,
        outcome: turn.outcome ?? null,
        error: turn.error ?? null,
        threadId: turnThreadId ?? null,
      })}
    </pre>
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  abandonTurn();
  invoked.length = 0;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

function mount(): void {
  act(() => {
    root.render(<Probe />);
  });
}

function unmount(): void {
  act(() => root.unmount());
  container.remove();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
}

function emitAct(channel: string, payload: EventPayload): void {
  act(() => {
    emit(channel, payload);
  });
}

function state(): Record<string, unknown> {
  const node = container.querySelector('[data-testid="turn"]');
  if (node === null) throw new Error('the probe did not render');
  return JSON.parse(node.textContent ?? '') as Record<string, unknown>;
}

const attachCalls = (): string[] =>
  invoked
    .filter((call) => call.channel === 'streams.attach')
    .map((call) => (call.request as { streamId: string }).streamId);

const detachCalls = (): string[] =>
  invoked
    .filter((call) => call.channel === 'streams.detach')
    .map((call) => (call.request as { streamId: string }).streamId);

// A turn is only open once the view has sent its prompt: the reducer drops run and
// stream facts while the turn is idle.
function openTurn(): void {
  act(() => {
    startTurn('thread-a');
  });
}

describe('turnStore', () => {
  it('follows the run, the stream and the chunks until the reply completes', () => {
    mount();
    openTurn();
    emitAct('facts.appended', { fact: fact('flow.run.started', { runId: 'run-1' }) });
    emitAct('facts.appended', {
      fact: fact('stream.started', { kind: 'reply', streamId: 'stream-1' }),
    });
    expect(state()).toMatchObject({ active: true, runId: 'run-1', streamId: 'stream-1' });
    expect(attachCalls()).toEqual(['stream-1']);

    act(() => {
      emit('streams.chunk', { streamId: 'stream-1', chunks: ['hello ', 'world'] });
    });
    expect(state()).toMatchObject({ text: 'hello world' });

    emitAct('facts.appended', { fact: fact('reply.completed', { text: 'hello world' }) });
    expect(state()).toMatchObject({ active: false, outcome: 'completed', streamId: null });
    expect(detachCalls()).toEqual(['stream-1']);
  });

  it('keeps a streaming turn when the view unmounts and comes back', () => {
    mount();
    openTurn();
    emitAct('facts.appended', { fact: fact('flow.run.started', { runId: 'run-1' }) });
    emitAct('facts.appended', {
      fact: fact('stream.started', { kind: 'reply', streamId: 'stream-1' }),
    });
    act(() => {
      emit('streams.chunk', { streamId: 'stream-1', chunks: ['partial'] });
    });
    unmount();

    act(() => {
      emit('streams.chunk', { streamId: 'stream-1', chunks: [' and more'] });
    });
    mount();
    expect(state()).toMatchObject({ active: true, text: 'partial and more' });
    // The store kept the attachment, so remounting does not re-attach.
    expect(attachCalls()).toEqual(['stream-1']);
  });

  it('closes a stopped turn as aborted and carries the reason', () => {
    mount();
    openTurn();
    emitAct('facts.appended', {
      fact: fact('stream.started', { kind: 'reply', streamId: 'stream-1' }),
    });
    emitAct('facts.appended', {
      fact: fact('stream.aborted', { reason: 'stopped by the user' }),
    });
    expect(state()).toMatchObject({
      active: false,
      outcome: 'aborted',
      error: 'stopped by the user',
    });
    expect(detachCalls()).toEqual(['stream-1']);
  });

  it('stops the run through the flows.cancel channel', () => {
    mount();
    act(() => {
      stopTurn();
    });
    openTurn();
    expect(invoked.filter((call) => call.channel === 'flows.cancel')).toHaveLength(0);

    emitAct('facts.appended', { fact: fact('flow.run.started', { runId: 'run-1' }) });
    emitAct('facts.appended', {
      fact: fact('stream.started', { kind: 'reply', streamId: 'stream-1' }),
    });
    act(() => {
      stopTurn();
    });
    expect(invoked).toContainEqual(
      expect.objectContaining({
        channel: 'flows.cancel',
        request: { runId: 'run-1', reason: 'stopped from the chat view' },
      }),
    );
  });

  it('opens a turn for its thread and abandons it back to idle', () => {
    mount();
    act(() => {
      startTurn('thread-a');
    });
    expect(state()).toMatchObject({ active: true, threadId: 'thread-a' });
    act(() => {
      abandonTurn();
    });
    expect(state()).toMatchObject({ active: false, threadId: null });
  });
});
