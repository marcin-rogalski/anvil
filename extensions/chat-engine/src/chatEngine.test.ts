import type { CallContext, FactDto } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

const engineFor = (
  options: {
    triggerFact?: FactDto;
    invoke?: (request: { capabilityId: string; input: unknown }) => Promise<{
      status: string;
      output?: unknown;
      reason?: string;
      error?: string;
    }>;
  } = {},
): CallContext =>
  ({
    triggerFact: options.triggerFact,
    invokeCapability: async (request) =>
      options.invoke?.(request) ?? { status: 'invoked', output: {} },
    provide: () => {},
    use: async () => {
      throw new Error('use is never used by this capability');
    },
    set: () => {},
    get: () => undefined,
    feedViews: () => {},
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }) as unknown as CallContext;

const fact = (type: string, payload: Record<string, unknown>) =>
  ({
    id: 'f-1',
    seq: 1,
    time: '2026-12-10T00:00:00.000Z',
    type,
    source: 'sessions',
    traceId: 't-1',
    spanId: '',
    parentSpanId: '',
    priority: 'normal',
    payload,
  }) as unknown as FactDto;

const correlation = { callId: 'c-1', sessionId: 's-1', exchangeId: 'e-1' };

describe('chat.engine.runToolCalls', () => {
  it('runs the calls the trigger fact names through the directory', async () => {
    const seen: { capabilityId: string; input: unknown }[] = [];
    const output = (await capabilityOf('chat.engine.runToolCalls').run(
      {},
      engineFor({
        triggerFact: fact('session.toolCalls', {
          sessionId: 's-1',
          exchangeId: 'e-1',
          calls: [{ id: 'c-1', name: 'srv--add', arguments: { a: 2, b: 2 } }],
        }),
        invoke: async (request) => {
          seen.push(request);
          return { status: 'invoked', output: { state: 'completed', text: '4' } };
        },
      }),
    )) as { results: { callId: string; state: string; text?: string }[] };
    expect(seen).toEqual([
      {
        capabilityId: 'context.executeTool',
        input: {
          name: 'srv--add',
          arguments: { a: 2, b: 2 },
          correlation,
        },
      },
    ]);
    expect(output.results).toEqual([{ callId: 'c-1', state: 'completed', text: '4' }]);
  });

  it('keeps a pending call pending until a decision resumes it', async () => {
    const output = (await capabilityOf('chat.engine.runToolCalls').run(
      {},
      engineFor({
        triggerFact: fact('session.toolCalls', {
          sessionId: 's-1',
          exchangeId: 'e-1',
          calls: [{ id: 'c-1', name: 'srv--add', arguments: {} }],
        }),
        invoke: async () => ({
          status: 'invoked',
          output: { state: 'pending', approvalId: 'ap-1' },
        }),
      }),
    )) as { results: { callId: string; state: string; approvalId?: string }[] };
    expect(output.results).toEqual([{ callId: 'c-1', state: 'pending', approvalId: 'ap-1' }]);
  });

  it('fails a call the directory does not know', async () => {
    const output = (await capabilityOf('chat.engine.runToolCalls').run(
      {},
      engineFor({
        triggerFact: fact('session.toolCalls', {
          sessionId: 's-1',
          exchangeId: 'e-1',
          calls: [{ id: 'c-1', name: 'nope', arguments: {} }],
        }),
        invoke: async () => ({
          status: 'invoked',
          output: { state: 'unknown', reason: 'no tool nope is in the directory' },
        }),
      }),
    )) as { results: { callId: string; state: string; reason?: string }[] };
    expect(output.results).toEqual([
      { callId: 'c-1', state: 'failed', reason: 'no tool nope is in the directory' },
    ]);
  });

  it('throws when neither the input nor the trigger carries calls', async () => {
    await expect(capabilityOf('chat.engine.runToolCalls').run({}, engineFor())).rejects.toThrow(
      'no calls',
    );
  });
});

describe('chat.engine.resumeToolCall', () => {
  it('runs the call the approval approved, through the directory with its approval id', async () => {
    const seen: { capabilityId: string; input: unknown }[] = [];
    const output = (await capabilityOf('chat.engine.resumeToolCall').run(
      {},
      engineFor({
        triggerFact: fact('approval.approved', {
          approvalId: 'ap-1',
          subject: { kind: 'operation', operationId: 'context.executeTool' },
          payloadSnapshot: { name: 'srv--add', arguments: { a: 1 }, correlation },
        }),
        invoke: async (request) => {
          seen.push(request);
          return { status: 'invoked', output: { state: 'completed', text: '7' } };
        },
      }),
    )) as { sessionId: string; exchangeId: string; results: { callId: string }[] };
    expect(seen).toEqual([
      { capabilityId: 'context.executeTool', input: { name: 'srv--add', approvalId: 'ap-1' } },
    ]);
    expect(output.sessionId).toBe('s-1');
    expect(output.exchangeId).toBe('e-1');
    expect(output.results).toEqual([{ callId: 'c-1', state: 'completed', text: '7' }]);
  });

  it('refuses the call a rejection froze', async () => {
    const output = (await capabilityOf('chat.engine.resumeToolCall').run(
      {},
      engineFor({
        triggerFact: fact('approval.rejected', {
          approvalId: 'ap-1',
          payloadSnapshot: { name: 'srv--add', correlation },
        }),
      }),
    )) as { results: { callId: string; state: string; reason: string }[] };
    expect(output.results).toEqual([
      { callId: 'c-1', state: 'failed', reason: 'a human rejected the call' },
    ]);
  });

  it('refuses the call an expiry left undecided', async () => {
    const output = (await capabilityOf('chat.engine.resumeToolCall').run(
      {},
      engineFor({
        triggerFact: fact('approval.expired', {
          approvalId: 'ap-1',
          payloadSnapshot: { name: 'srv--add', correlation },
        }),
      }),
    )) as { results: { callId: string; state: string; reason: string }[] };
    expect(output.results).toEqual([
      { callId: 'c-1', state: 'failed', reason: 'the approval expired' },
    ]);
  });

  it('throws when the frozen call carries no coordinates', async () => {
    await expect(
      capabilityOf('chat.engine.resumeToolCall').run(
        {},
        engineFor({
          triggerFact: fact('approval.approved', {
            approvalId: 'ap-1',
            payloadSnapshot: { name: 'srv--add' },
          }),
        }),
      ),
    ).rejects.toThrow('no coordinates');
  });
});
