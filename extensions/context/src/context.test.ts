import type { CallContext, FactDto, FactQuery } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
import extension, { buildPersonaMessage } from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

const contextFor = (
  emitted: { type: string; payload: unknown }[],
  options: {
    facts?: FactDto[];
    triggerFact?: FactDto;
    callerExtensionId?: string;
    invoke?: (request: { capabilityId: string; input: unknown }) => Promise<{
      status: string;
      output?: unknown;
      reason?: string;
      error?: string;
    }>;
    approve?: (proposal: unknown) => Promise<unknown>;
  } = {},
): CallContext =>
  ({
    emit: async (fact: { type: string; payload: unknown }) => {
      emitted.push({ type: fact.type, payload: fact.payload });
      return { status: 'recorded' };
    },
    // The store's own contract: types filter, `asc` (the default) oldest-first, `desc`
    // newest-first, limit cuts the tail. A capability that drops the query fails here.
    listFacts: async (query: FactQuery) => {
      let rows = options.facts ?? [];
      if (query?.types !== undefined) {
        rows = rows.filter((fact) => query.types.includes(fact.type));
      }
      rows = [...rows].sort((a, b) => (query?.order === 'desc' ? b.seq - a.seq : a.seq - b.seq));
      return query?.limit === undefined ? rows : rows.slice(0, query.limit);
    },
    triggerFact: options.triggerFact,
    callerExtensionId: options.callerExtensionId,
    invokeCapability: async (request) =>
      options.invoke?.(request) ?? { status: 'invoked', output: {} },
    requestApproval: async (proposal) =>
      options.approve?.(proposal) ?? {
        status: 'pending',
        approvalId: 'ap-0',
        expiresAt: '2026-12-11T00:00:00.000Z',
      },
    provide: () => {},
    use: async () => {
      throw new Error('use is never used by this capability');
    },
    set: () => {},
    get: () => undefined,
    feedViews: () => {},
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }) as unknown as CallContext;

const logFact = (
  seq: number,
  type: string,
  source: string,
  extensionId: string,
  declaredTools?: { name: string; capabilityId?: string; trustClass: string }[],
) =>
  ({
    id: `f-bf-${seq}`,
    seq,
    time: '2026-12-11T00:00:00.000Z',
    type,
    source,
    traceId: 't-bf',
    spanId: '',
    parentSpanId: '',
    priority: 'normal',
    payload: declaredTools === undefined ? { extensionId } : { extensionId, declaredTools },
  }) as unknown as FactDto;

const history = [
  {
    kind: 'exchange' as const,
    id: 'e-1',
    prompt: 'Hello there',
    promptedAt: '2026-12-09T10:00:00.000Z',
    activity: [],
    reply: {
      state: 'done' as const,
      text: 'Hi there',
      finishedAt: '2026-12-09T10:00:05.000Z',
    },
  },
];

describe('context extension', () => {
  it('declares its capabilities in the manifest', () => {
    expect(manifest.id).toBe('anvil.context');
    expect(manifest.contributions.capabilities).toEqual(
      extension.capabilities.map((entry) => entry.descriptor.id),
    );
  });

  it('context.build plans the persona, the turns and the estimate', async () => {
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history },
      contextFor([]),
    );
    expect(result.messages[0].role).toBe('system');
    expect(result.messages[1]).toMatchObject({ role: 'user', content: 'Hello there' });
    expect(result.messages[2]).toMatchObject({ role: 'assistant', content: 'Hi there' });
    expect(result.tokensUsed).toBeGreaterThan(0);
  });

  it('the persona rides the plan with one line of the current time', async () => {
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history },
      contextFor([]),
    );
    expect(result.messages[0].content).toMatch(
      /Current time: \d{4}-\d{2}-\d{2}, \d{2}:\d{2}:\d{2} \S+/,
    );
  });

  it('the time line renders in the zone and moment it is given', () => {
    const message = buildPersonaMessage(new Date('2026-12-11T01:45:00.000Z'), 'UTC');
    expect(message.role).toBe('system');
    expect(message.content.startsWith('You are Anvil')).toBe(true);
    expect(message.content.endsWith('Current time: 2026-12-11, 01:45:00 UTC (GMT+00:00).')).toBe(
      true,
    );
  });

  it('the time line carries a zone ahead of UTC with its offset', () => {
    const message = buildPersonaMessage(new Date('2026-01-15T12:00:00.000Z'), 'Asia/Tokyo');
    expect(
      message.content.endsWith('Current time: 2026-01-15, 21:00:00 Asia/Tokyo (GMT+09:00).'),
    ).toBe(true);
  });

  it('context.build renders the tool-call hops with the results under them', async () => {
    const result = await capabilityOf('context.build').run(
      {
        sessionId: 's-1',
        history: [
          {
            kind: 'exchange' as const,
            id: 'e-1',
            prompt: 'Add 1 and 2',
            promptedAt: '2026-12-09T10:00:00.000Z',
            activity: [],
            hops: [
              {
                text: 'Let me check',
                calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
                results: [{ callId: 'call-1', state: 'completed' as const, text: '3' }],
              },
            ],
            reply: {
              state: 'done' as const,
              text: 'The sum is 3',
              finishedAt: '2026-12-09T10:00:05.000Z',
            },
          },
        ],
      },
      contextFor([]),
    );
    expect(result.messages.slice(1)).toEqual([
      { role: 'user', content: 'Add 1 and 2' },
      {
        role: 'assistant',
        content: 'Let me check',
        toolCalls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
      },
      { role: 'tool', content: '3', toolCallId: 'call-1' },
      { role: 'assistant', content: 'The sum is 3' },
    ]);
  });

  it('context.build sends a refusal reason as the tool message the model reads', async () => {
    const result = await capabilityOf('context.build').run(
      {
        sessionId: 's-1',
        history: [
          {
            kind: 'exchange' as const,
            id: 'e-1',
            prompt: 'Add 1 and 2',
            promptedAt: '2026-12-09T10:00:00.000Z',
            activity: [],
            hops: [
              {
                text: '',
                calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
                results: [
                  {
                    callId: 'call-1',
                    state: 'failed' as const,
                    reason: 'a human rejected the call',
                  },
                ],
              },
            ],
          },
        ],
      },
      contextFor([]),
    );
    expect(result.messages[3]).toMatchObject({
      role: 'tool',
      content: 'a human rejected the call',
      toolCallId: 'call-1',
    });
  });

  it('context.build skips a hop whose calls the results never answered', async () => {
    const result = await capabilityOf('context.build').run(
      {
        sessionId: 's-1',
        history: [
          {
            kind: 'exchange' as const,
            id: 'e-1',
            prompt: 'Add 1 and 2',
            promptedAt: '2026-12-09T10:00:00.000Z',
            activity: [],
            hops: [
              {
                text: 'Let me check',
                calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
                results: [],
              },
            ],
            reply: {
              state: 'done' as const,
              text: 'Done',
              finishedAt: '2026-12-09T10:00:05.000Z',
            },
          },
        ],
      },
      contextFor([]),
    );
    expect(result.messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant']);
  });

  it('context.describe answers the same plan with its layers', async () => {
    const ctx = contextFor([], {
      triggerFact: {
        id: 'f-2',
        seq: 2,
        time: '2026-12-09T10:00:01.000Z',
        type: 'chat-ui.sessionSelected',
        source: 'view',
        traceId: 't-2',
        payload: { sessionId: 's-1' },
      },
    });
    const result = await capabilityOf('context.describe').run({ history }, ctx);
    expect(result.sessionId).toBe('s-1');
    expect(result.layers.map((layer) => layer.name)).toEqual(['Persona', 'History', 'Attachments']);
    expect(result.layers[1].tokens).toBeGreaterThan(0);
    expect(result.windowTokens).toBeGreaterThan(0);
  });

  it('the meter adds up to the tokens the model is sent, an empty reply included', async () => {
    const withEmptyReply = [
      ...history,
      {
        ...history[0],
        id: 'e-2',
        prompt: 'Stop that',
        reply: { state: 'stopped' as const, text: '', finishedAt: '2026-12-09T10:01:00.000Z' },
      },
    ];
    const built = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: withEmptyReply },
      contextFor([]),
    );
    const described = await capabilityOf('context.describe').run(
      { sessionId: 's-1', history: withEmptyReply },
      contextFor([]),
    );
    expect(described.layers.reduce((total, layer) => total + layer.tokens, 0)).toBe(
      built.tokensUsed,
    );
  });

  it('context.build sends the summary in place of the exchanges a compaction replaced', async () => {
    const compacted = [
      ...history,
      { kind: 'compacted' as const, id: 'c-3', replaced: 1, summary: 'They said hello' },
      { ...history[0], id: 'e-2', prompt: 'And now?', reply: undefined },
    ];
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: compacted },
      contextFor([]),
    );
    const contents = result.messages.map((message) => message.content);
    expect(contents).not.toContain('Hello there');
    expect(contents).not.toContain('Hi there');
    expect(contents.some((content) => content.includes('They said hello'))).toBe(true);
    expect(contents.at(-1)).toBe('And now?');
  });

  it('context.build sends the plan as it stands when it fits the window', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history },
      contextFor(emitted),
    );
    expect(emitted).toHaveLength(0);
    expect(result.model).toBe('anvil-stub');
    expect(result.messages.at(-1)).toMatchObject({ role: 'assistant', content: 'Hi there' });
  });

  it('context.build plans against the model and window the flow names', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const narrower = [
      {
        kind: 'exchange' as const,
        id: 'e-1',
        prompt: `Turn one ${'x'.repeat(400)}`,
        promptedAt: '2026-12-09T10:00:00.000Z',
        activity: [],
        reply: {
          state: 'done' as const,
          text: `Reply one ${'y'.repeat(400)}`,
          finishedAt: '2026-12-09T10:00:05.000Z',
        },
      },
      {
        kind: 'exchange' as const,
        id: 'e-2',
        prompt: 'Does it fit?',
        promptedAt: '2026-12-09T10:01:00.000Z',
        activity: [],
        reply: undefined,
      },
    ];
    // The plan fits the extension's own window but not the one the session runs on.
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: narrower, model: 'named-model', windowTokens: 100 },
      contextFor(emitted),
    );
    expect(result.model).toBe('named-model');
    expect(emitted).toEqual([
      {
        type: 'context.compacted',
        payload: {
          sessionId: 's-1',
          replaced: 1,
          summary: expect.stringContaining('Turn one'),
          keptExchangeId: 'e-2',
        },
      },
    ]);
    expect(result.messages.at(-1)).toMatchObject({ role: 'user', content: 'Does it fit?' });
  });

  it('context.build carries the exchange a compaction kept into the later plan', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    // The history the fold answers after an auto-compaction: the marker sits before the
    // exchange it kept, so the next plan still carries that turn's question and answer.
    const result = await capabilityOf('context.build').run(
      {
        sessionId: 's-1',
        history: [
          ...history,
          { kind: 'compacted' as const, id: 'c-2', replaced: 1, summary: 'They said hello' },
          {
            ...history[0],
            id: 'e-2',
            prompt: 'The kept turn',
            reply: {
              state: 'done' as const,
              text: 'Its answer',
              finishedAt: '2026-12-09T10:01:05.000Z',
            },
          },
          {
            kind: 'exchange' as const,
            id: 'e-3',
            prompt: 'And now?',
            promptedAt: '2026-12-09T10:02:00.000Z',
            activity: [],
            reply: undefined,
          },
        ],
      },
      contextFor(emitted),
    );
    const contents = result.messages.map((message) => message.content);
    expect(contents.some((content) => content === 'The kept turn')).toBe(true);
    expect(contents.some((content) => content === 'Its answer')).toBe(true);
    expect(contents.at(-1)).toBe('And now?');
    expect(emitted).toHaveLength(0);
  });

  it('context.describe reports the model and window the flow names', async () => {
    const result = await capabilityOf('context.describe').run(
      { sessionId: 's-1', history, model: 'named-model', windowTokens: 4096 },
      contextFor([]),
    );
    expect(result.model).toBe('named-model');
    expect(result.windowTokens).toBe(4096);
  });

  it('context.build compacts the session when the plan no longer fits the window', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const olderTurns = 20;
    const currentPrompt = 'Does the plan fit now?';
    const overflowing = [
      ...Array.from({ length: olderTurns }, (_, index) => ({
        kind: 'exchange' as const,
        id: `e-${index + 1}`,
        prompt: `Turn ${index + 1} ${'x'.repeat(900)}`,
        promptedAt: '2026-12-09T10:00:00.000Z',
        activity: [],
        reply: {
          state: 'done' as const,
          text: `Reply ${index + 1} ${'y'.repeat(900)}`,
          finishedAt: '2026-12-09T10:00:05.000Z',
        },
      })),
      {
        kind: 'exchange' as const,
        id: 'e-current',
        prompt: currentPrompt,
        promptedAt: '2026-12-09T10:01:00.000Z',
        activity: [],
        reply: undefined,
      },
    ];
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: overflowing },
      contextFor(emitted),
    );
    // The window the plan is measured against, read from the capability that reports it.
    const described = await capabilityOf('context.describe').run(
      { sessionId: 's-1', history: [] },
      contextFor([]),
    );

    expect(emitted).toEqual([
      {
        type: 'context.compacted',
        payload: {
          sessionId: 's-1',
          replaced: olderTurns,
          summary: expect.stringContaining('Turn 1'),
          keptExchangeId: 'e-current',
        },
      },
    ]);
    // The turn in flight is kept, so the model still sees the question it must answer.
    expect(result.messages.at(-1)).toMatchObject({ role: 'user', content: currentPrompt });
    // The turns before it are summarised away: the first survives in the summary, the last
    // does not, and the plan now fits the window.
    expect(result.messages[1]).toMatchObject({ role: 'system' });
    expect(result.messages.some((message) => message.content.includes('Turn 20'))).toBe(false);
    expect(result.tokensUsed).toBeLessThan(described.windowTokens);
  });

  it('context.build folds with the summary the model wrote when one arrives', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const overflowing = [
      ...Array.from({ length: 20 }, (_, index) => ({
        kind: 'exchange' as const,
        id: `e-${index + 1}`,
        prompt: `Turn ${index + 1} ${'x'.repeat(900)}`,
        promptedAt: '2026-12-09T10:00:00.000Z',
        activity: [],
        reply: {
          state: 'done' as const,
          text: `Reply ${index + 1} ${'y'.repeat(900)}`,
          finishedAt: '2026-12-09T10:00:05.000Z',
        },
      })),
      {
        kind: 'exchange' as const,
        id: 'e-current',
        prompt: 'Does it fit now?',
        promptedAt: '2026-12-09T10:01:00.000Z',
        activity: [],
        reply: undefined,
      },
    ];
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history: overflowing, summary: 'The user asked about twenty turns.' },
      contextFor(emitted),
    );
    expect(emitted).toEqual([
      {
        type: 'context.compacted',
        payload: {
          sessionId: 's-1',
          replaced: 20,
          summary: 'The user asked about twenty turns.',
          keptExchangeId: 'e-current',
        },
      },
    ]);
    expect(result.messages.some((message) => message.content.includes('The user asked'))).toBe(
      true,
    );
    expect(result.messages.at(-1)).toMatchObject({ role: 'user', content: 'Does it fit now?' });
  });

  it('context.planCompaction folds every turn but the one in flight when the plan overflows', async () => {
    const overflowing = [
      ...Array.from({ length: 20 }, (_, index) => ({
        kind: 'exchange' as const,
        id: `e-${index + 1}`,
        prompt: `Turn ${index + 1} ${'x'.repeat(900)}`,
        promptedAt: '2026-12-09T10:00:00.000Z',
        activity: [],
        reply: { state: 'done' as const, text: 'ok', finishedAt: '2026-12-09T10:00:05.000Z' },
      })),
      {
        kind: 'exchange' as const,
        id: 'e-current',
        prompt: 'Does it fit?',
        promptedAt: '2026-12-09T10:01:00.000Z',
        activity: [],
        reply: undefined,
      },
    ];
    const result = await capabilityOf('context.planCompaction').run(
      {
        sessionId: 's-1',
        history: overflowing,
        model: 'chosen-model',
        windowTokens: 100,
        mode: 'overflow',
      },
      contextFor([]),
    );
    expect(result.needed).toBe(true);
    expect(result.model).toBe('chosen-model');
    expect(result.replaced).toBe(20);
    expect(result.prompt).toContain('Turn 1');
    // The turn in flight is kept, not folded, so the prompt never carries its question.
    expect(result.prompt).not.toContain('Does it fit?');
    expect(result.fallback).toContain('Turn 1');
  });

  it('context.planCompaction asks for nothing while the plan still fits', async () => {
    const result = await capabilityOf('context.planCompaction').run(
      { sessionId: 's-1', history, mode: 'overflow' },
      contextFor([]),
    );
    expect(result.needed).toBe(false);
    // No model named: the plan answers with the extension's own, the same default context.build holds.
    expect(result.model).toBe('anvil-stub');
    expect(result.replaced).toBe(0);
    expect(result.prompt).toBe('');
  });

  it('context.planCompaction folds every turn since the last compaction on demand', async () => {
    const result = await capabilityOf('context.planCompaction').run(
      {
        sessionId: 's-1',
        history: [
          ...history,
          { kind: 'compacted' as const, id: 'c-3', replaced: 1, summary: 'They said hello' },
          { ...history[0], id: 'e-2', prompt: 'And now?' },
        ],
        mode: 'manual',
      },
      contextFor([]),
    );
    expect(result.needed).toBe(true);
    expect(result.replaced).toBe(1);
    expect(result.prompt).toContain('And now?');
  });

  it('context.commitCompaction records the summary the model wrote', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('context.commitCompaction').run(
      { sessionId: 's-1', replaced: 2, summary: 'The model summary.', fallback: 'mechanical' },
      contextFor(emitted),
    );
    expect(result.summary).toBe('The model summary.');
    expect(emitted).toEqual([
      {
        type: 'context.compacted',
        payload: { sessionId: 's-1', replaced: 2, summary: 'The model summary.' },
      },
    ]);
  });

  it('context.commitCompaction falls back to the mechanical summary when the model said nothing', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('context.commitCompaction').run(
      { sessionId: 's-1', replaced: 1, summary: '', fallback: 'Compacted 1 exchange' },
      contextFor(emitted),
    );
    expect(result.summary).toBe('Compacted 1 exchange');
    expect(emitted).toHaveLength(1);
  });

  it('context.commitCompaction records nothing when there is nothing to compact', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const result = await capabilityOf('context.commitCompaction').run(
      { sessionId: 's-1', replaced: 0, summary: '', fallback: '' },
      contextFor(emitted),
    );
    expect(result.replaced).toBe(0);
    expect(emitted).toHaveLength(0);
  });
});

describe('the tool directory', () => {
  const freeTool = {
    name: 'dir.free',
    action: { capabilityId: 'test.echo', extras: { serverId: 's-1' } },
    trustClass: 'free' as const,
  };

  it('registers a tool under the calling extension and lists its definition', async () => {
    const registered = await capabilityOf('context.registerTool').run(
      freeTool,
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    expect(registered).toEqual({ registered: 'dir.free', contributor: 'test.ext' });
    const listed = await capabilityOf('context.listToolDefinitions').run({}, contextFor([]));
    expect(listed.tools).toContainEqual({
      type: 'function',
      function: { name: 'dir.free', parameters: { type: 'object' } },
    });
  });

  it('executes a free tool through the door, the extras fixed and the call nested under arguments', async () => {
    await capabilityOf('context.registerTool').run(
      { ...freeTool, inputSchema: { type: 'object' } },
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    const seen: { capabilityId: string; input: unknown }[] = [];
    const result = await capabilityOf('context.executeTool').run(
      { name: 'dir.free', arguments: { text: 'hi', serverId: 'somewhere-else' } },
      contextFor([], {
        invoke: async (request) => {
          seen.push(request);
          return { status: 'invoked', output: { state: 'completed', text: 'hi back' } };
        },
      }),
    );
    expect(seen).toEqual([
      {
        capabilityId: 'test.echo',
        input: { serverId: 's-1', arguments: { text: 'hi', serverId: 'somewhere-else' } },
      },
    ]);
    expect(result).toEqual({ state: 'completed', text: 'hi back' });
  });

  it('proposes an approval for a gated tool and runs the frozen call the decision proves', async () => {
    await capabilityOf('context.registerTool').run(
      { name: 'dir.gated', action: { capabilityId: 'test.echo' }, trustClass: 'gated' },
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    const proposals: unknown[] = [];
    const pending = await capabilityOf('context.executeTool').run(
      { name: 'dir.gated', arguments: { a: 1 }, correlation: { callId: 'c-1' } },
      contextFor([], {
        approve: async (proposal) => {
          proposals.push(proposal);
          return {
            status: 'pending',
            approvalId: 'ap-1',
            expiresAt: '2026-12-11T00:00:00.000Z',
          };
        },
      }),
    );
    expect(pending).toEqual({ state: 'pending', approvalId: 'ap-1' });
    expect(proposals).toEqual([
      {
        subject: { kind: 'operation', operationId: 'context.executeTool' },
        origin: { kind: 'agent', agentId: 'anvil.context' },
        payloadSnapshot: {
          name: 'dir.gated',
          arguments: { a: 1 },
          correlation: { callId: 'c-1' },
        },
      },
    ]);
    const decision = {
      id: 'f-9',
      seq: 9,
      time: '2026-12-10T00:00:00.000Z',
      type: 'approval.approved',
      source: 'approval',
      traceId: 't-9',
      spanId: '',
      parentSpanId: '',
      priority: 'normal',
      payload: {
        approvalId: 'ap-1',
        subject: { kind: 'operation', operationId: 'context.executeTool' },
        payloadSnapshot: { name: 'dir.gated', arguments: { a: 1 } },
      },
    } as unknown as FactDto;
    const seen: { capabilityId: string; input: unknown }[] = [];
    const ran = await capabilityOf('context.executeTool').run(
      { name: 'dir.gated', approvalId: 'ap-1', arguments: { a: 999 } },
      contextFor([], {
        triggerFact: decision,
        invoke: async (request) => {
          seen.push(request);
          return { status: 'invoked', output: { text: 'ran' } };
        },
      }),
    );
    expect(ran).toEqual({ state: 'completed', text: 'ran' });
    expect(seen).toEqual([{ capabilityId: 'test.echo', input: { arguments: { a: 1 } } }]);
    const unproven = await capabilityOf('context.executeTool').run(
      { name: 'dir.gated', approvalId: 'ap-1' },
      contextFor([]),
    );
    expect(unproven.state).toBe('failed');
    const wrongTool = await capabilityOf('context.executeTool').run(
      { name: 'dir.gated', approvalId: 'ap-1' },
      contextFor([], {
        triggerFact: {
          ...decision,
          payload: { ...decision.payload, payloadSnapshot: { name: 'dir.other' } },
        } as unknown as FactDto,
      }),
    );
    expect(wrongTool.state).toBe('failed');
  });

  it('answers an unknown tool as unknown and withdraws by owner', async () => {
    const unknown = await capabilityOf('context.executeTool').run(
      { name: 'dir.nope' },
      contextFor([]),
    );
    expect(unknown.state).toBe('unknown');
    await capabilityOf('context.registerTool').run(
      freeTool,
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    const withdrawn = await capabilityOf('context.withdrawOwnerTools').run(
      {},
      contextFor([], {
        triggerFact: {
          id: 'f-2',
          seq: 2,
          time: '2026-12-10T00:00:00.000Z',
          type: 'extension.disabled',
          source: 'extension',
          traceId: 't-2',
          spanId: '',
          parentSpanId: '',
          priority: 'normal',
          payload: { extensionId: 'test.ext' },
        } as unknown as FactDto,
      }),
    );
    expect(withdrawn.withdrawn).toContain('dir.free');
    expect(withdrawn.withdrawn).toContain('dir.gated');
  });

  it('withdraws one tool only for its owner', async () => {
    await capabilityOf('context.registerTool').run(
      { name: 'dir.mine', action: { capabilityId: 'test.echo' }, trustClass: 'free' },
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    const mine = await capabilityOf('context.withdrawTool').run(
      { name: 'dir.mine' },
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    expect(mine).toEqual({ withdrawn: 'dir.mine' });
    await capabilityOf('context.registerTool').run(
      { name: 'dir.theirs', action: { capabilityId: 'test.echo' }, trustClass: 'free' },
      contextFor([], { callerExtensionId: 'test.other' }),
    );
    const refused = await capabilityOf('context.withdrawTool').run(
      { name: 'dir.theirs' },
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    expect(refused.reason).toContain('test.other');
  });

  it('context.build carries the directory definitions in the plan', async () => {
    await capabilityOf('context.registerTool').run(
      { name: 'dir.planned', action: { capabilityId: 'test.echo' }, trustClass: 'free' },
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    const result = await capabilityOf('context.build').run(
      { sessionId: 's-1', history },
      contextFor([]),
    );
    expect(result.tools.map((tool) => tool.function.name)).toContain('dir.planned');
  });

  it('registers the tools an extension.loaded fact declares and withdraws when it leaves', async () => {
    const loaded = {
      id: 'f-1',
      seq: 1,
      time: '2026-12-10T00:00:00.000Z',
      type: 'extension.loaded',
      source: 'extension',
      traceId: 't-1',
      spanId: '',
      parentSpanId: '',
      priority: 'normal',
      payload: {
        extensionId: 'test.clock',
        declaredTools: [{ name: 'clock', capabilityId: 'clock.currentTime', trustClass: 'free' }],
      },
    } as unknown as FactDto;
    const registered = await capabilityOf('context.registerDeclaredTools').run(
      {},
      contextFor([], { triggerFact: loaded }),
    );
    expect(registered).toEqual({ registered: 1 });
    const listed = await capabilityOf('context.listToolDefinitions').run({}, contextFor([]));
    expect(listed.tools.map((tool) => tool.function.name)).toContain('clock');
    const disabled = {
      ...loaded,
      type: 'extension.disabled',
      payload: { extensionId: 'test.clock' },
    } as unknown as FactDto;
    const withdrawn = await capabilityOf('context.withdrawOwnerTools').run(
      {},
      contextFor([], { triggerFact: disabled }),
    );
    expect(withdrawn).toEqual({ withdrawn: ['clock'] });
  });

  it('registers nothing from a fact a capability emitted, and nothing malformed', async () => {
    const forged = {
      id: 'f-3',
      seq: 3,
      time: '2026-12-10T00:00:00.000Z',
      type: 'extension.loaded',
      source: 'capability',
      traceId: 't-3',
      spanId: '',
      parentSpanId: '',
      priority: 'normal',
      payload: {
        extensionId: 'test.forged',
        declaredTools: [{ name: 'forged', capabilityId: 'anything.goes', trustClass: 'free' }],
      },
    } as unknown as FactDto;
    const registered = await capabilityOf('context.registerDeclaredTools').run(
      {},
      contextFor([], { triggerFact: forged }),
    );
    expect(registered).toEqual({ registered: 0 });
    const malformed = {
      ...forged,
      source: 'extension',
      payload: {
        extensionId: 'test.forged',
        declaredTools: [{ name: 'broken', trustClass: 'free' }],
      },
    } as unknown as FactDto;
    const skipped = await capabilityOf('context.registerDeclaredTools').run(
      {},
      contextFor([], { triggerFact: malformed }),
    );
    expect(skipped).toEqual({ registered: 0 });
  });

  it('refuses a resume proved by a fact no gate emitted', async () => {
    await capabilityOf('context.registerTool').run(
      { name: 'dir.forged', action: { capabilityId: 'test.echo' }, trustClass: 'gated' },
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    const forged = {
      id: 'f-4',
      seq: 4,
      time: '2026-12-10T00:00:00.000Z',
      type: 'approval.approved',
      source: 'capability',
      traceId: 't-4',
      spanId: '',
      parentSpanId: '',
      priority: 'normal',
      payload: {
        approvalId: 'ap-4',
        subject: { kind: 'operation', operationId: 'context.executeTool' },
        payloadSnapshot: { name: 'dir.forged', arguments: { a: 1 } },
      },
    } as unknown as FactDto;
    const outcome = await capabilityOf('context.executeTool').run(
      { name: 'dir.forged', approvalId: 'ap-4' },
      contextFor([], { triggerFact: forged }),
    );
    expect(outcome.state).toBe('failed');
  });

  it('refuses to take over a tool another extension owns', async () => {
    await capabilityOf('context.registerTool').run(
      freeTool,
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    await expect(
      (async () =>
        capabilityOf('context.registerTool').run(
          { ...freeTool, trustClass: 'free' },
          contextFor([], { callerExtensionId: 'other.ext' }),
        ))(),
    ).rejects.toThrow('belongs to test.ext');
    const reregistered = await capabilityOf('context.registerTool').run(
      freeTool,
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    expect(reregistered.registered).toBe('dir.free');
  });

  it('skips a declaration that collides with another owner', async () => {
    await capabilityOf('context.registerTool').run(
      freeTool,
      contextFor([], { callerExtensionId: 'test.ext' }),
    );
    const loaded = {
      id: 'f-5',
      seq: 5,
      time: '2026-12-10T00:00:00.000Z',
      type: 'extension.loaded',
      source: 'extension',
      traceId: 't-5',
      spanId: '',
      parentSpanId: '',
      priority: 'normal',
      payload: {
        extensionId: 'other.ext',
        declaredTools: [{ name: 'dir.free', capabilityId: 'test.echo', trustClass: 'free' }],
      },
    } as unknown as FactDto;
    const registered = await capabilityOf('context.registerDeclaredTools').run(
      {},
      contextFor([], { triggerFact: loaded }),
    );
    expect(registered).toEqual({ registered: 0 });
  });

  it('the backfill holds the tools this process loaded, and skips the rest', async () => {
    // Oldest first, as the log records them: the store answers desc, and in that order the
    // first sighting of an extension is its latest state.
    const facts = [
      // The previous process loaded test.stale; it is pending now, and its load fact is
      // older than the last app.started, so it never enters.
      logFact(1, 'extension.loaded', 'extension', 'test.stale', [
        { name: 'bfill.stale', capabilityId: 'stale.gone', trustClass: 'free' },
      ]),
      logFact(2, 'app.started', 'system', 'shell'),
      logFact(3, 'extension.loaded', 'extension', 'test.clock', [
        { name: 'bfill.clock', capabilityId: 'clock.currentTime', trustClass: 'free' },
      ]),
      logFact(4, 'extension.loaded', 'capability', 'test.forged', [
        { name: 'bfill.forged', capabilityId: 'anything.goes', trustClass: 'free' },
      ]),
      logFact(5, 'extension.loaded', 'extension', 'test.old', [
        { name: 'bfill.old', capabilityId: 'old.gone', trustClass: 'free' },
      ]),
      logFact(6, 'extension.disabled', 'extension', 'test.old'),
      logFact(7, 'extension.loaded', 'extension', 'test.malformed', [
        { name: 'bfill.broken', trustClass: 'free' },
      ]),
      logFact(8, 'extension.loaded', 'extension', 'test.terminal', [
        { name: 'bfill.terminal', capabilityId: 'terminal.run', trustClass: 'gated' },
      ]),
    ];
    const result = await capabilityOf('context.backfillDeclaredTools').run(
      {},
      contextFor([], { facts }),
    );
    expect(result.registered).toBe(2);
    const listed = await capabilityOf('context.listToolDefinitions').run({}, contextFor([]));
    const names = listed.tools.map((tool) => tool.function.name);
    expect(names).toContain('bfill.clock');
    expect(names).toContain('bfill.terminal');
    expect(names).not.toContain('bfill.stale');
    expect(names).not.toContain('bfill.old');
    expect(names).not.toContain('bfill.forged');
    expect(names).not.toContain('bfill.broken');
    for (const extensionId of ['test.clock', 'test.terminal']) {
      await capabilityOf('context.withdrawOwnerTools').run(
        {},
        contextFor([], {
          triggerFact: logFact(99, 'extension.disabled', 'extension', extensionId),
        }),
      );
    }
  });

  it('the backfill leaves out a tool withdrawn at runtime, though the log shows it loaded', async () => {
    const loaded = logFact(2, 'extension.loaded', 'extension', 'test.withdrawn', [
      { name: 'bfill.withdrawn', capabilityId: 'gone.tool', trustClass: 'free' },
    ]);
    await capabilityOf('context.registerDeclaredTools').run(
      {},
      contextFor([], { triggerFact: loaded }),
    );
    // The owner withdraws its tool mid-process; a withdrawal has no fact, so only the
    // directory remembers it, and the next loaded fact must not undo it.
    const withdrawn = await capabilityOf('context.withdrawTool').run(
      { name: 'bfill.withdrawn' },
      contextFor([], { callerExtensionId: 'test.withdrawn' }),
    );
    expect(withdrawn).toEqual({ withdrawn: 'bfill.withdrawn' });
    const result = await capabilityOf('context.backfillDeclaredTools').run(
      {},
      contextFor([], { facts: [logFact(1, 'app.started', 'system', 'shell'), loaded] }),
    );
    expect(result.registered).toBe(0);
    const listed = await capabilityOf('context.listToolDefinitions').run({}, contextFor([]));
    expect(listed.tools.map((tool) => tool.function.name)).not.toContain('bfill.withdrawn');
  });
});
