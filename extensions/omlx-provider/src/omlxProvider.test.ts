import type { CallContext, StreamProducer } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { afterEach, describe, expect, it, vi } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

interface FakeStream {
  readonly producer: StreamProducer;
  readonly pushed: string[];
  readonly closed: { kind: string; text?: string; reason?: string } | undefined;
  cancel(reason: string): Promise<void>;
}

function fakeStream(streamId = 'st-1'): FakeStream {
  const pushed: string[] = [];
  let resolveTerminated: () => void = () => {};
  let closed: FakeStream['closed'];
  const producer: StreamProducer = {
    streamId,
    push: (chunk) => pushed.push(chunk),
    close: async (outcome) => {
      closed = outcome;
      resolveTerminated();
    },
    terminated: new Promise<void>((resolve) => {
      resolveTerminated = resolve;
    }),
  };
  return {
    producer,
    pushed,
    get closed() {
      return closed;
    },
    cancel: async () => {
      // The registry writes the terminal itself; the producer's close stays untouched.
      resolveTerminated();
    },
  };
}

const encoder = new TextEncoder();

/** A response whose body hands out the given frames one read at a time; the last frame
 * stays unread until the test asks for it, so a cancel can land mid-reply. */
function sseResponse(
  frames: readonly string[],
  options: { holdLast?: boolean } = {},
): {
  response: Response;
  release: () => void;
} {
  const held = options.holdLast === true ? frames.slice(0, -1) : [...frames];
  const pending = options.holdLast === true ? [frames[frames.length - 1] ?? ''] : [];
  let releaseReader: (() => void) | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of held) controller.enqueue(encoder.encode(frame));
      if (pending.length > 0) {
        releaseReader = () => {
          for (const frame of pending) controller.enqueue(encoder.encode(frame));
          controller.close();
          releaseReader = undefined;
        };
      } else {
        controller.close();
      }
    },
  });
  return {
    response: new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    release: () => releaseReader?.(),
  };
}

const deltaFrame = (content: string): string =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;

const reasoningFrame = (text: string): string =>
  `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: text } }] })}\n\n`;

const toolCallFrame = (fragment: Record<string, unknown>): string =>
  `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [fragment] } }] })}\n\n`;

const messages = [
  { role: 'system', content: 'persona' },
  { role: 'user', content: 'Hello there' },
];

interface FetchCall {
  url: string;
  init: RequestInit;
}

function stubFetch(responses: (() => Response | Promise<Response>)[]): {
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  let index = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses[index] ?? (() => new Response(null, { status: 500 }));
    index += 1;
    return next();
  });
  return { calls };
}

function contextFor(
  stream: FakeStream,
  options: { settings?: unknown; triggerFact?: unknown; thinking?: FakeStream } = {},
): CallContext {
  // startReply opens the reply stream first and the thinking stream second.
  const thinking = options.thinking ?? fakeStream('st-think');
  let opened = 0;
  return {
    settings: options.settings,
    openStream: async () => (opened++ === 0 ? stream.producer : thinking.producer),
    attach: async function* () {},
    cancel: async (streamId: string) => {
      await stream.cancel('the person stopped the reply');
      expect(streamId).toBe('st-1');
    },
    triggerFact: options.triggerFact,
    signal: new AbortController().signal,
    emit: async () => ({ status: 'recorded' }),
    listFacts: async () => [],
    provide: () => {},
    use: async () => {
      throw new Error('use is never used by these capabilities');
    },
    set: () => {},
    get: () => undefined,
    feedViews: () => {},
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  } as unknown as CallContext;
}

const start = async (ctx: CallContext) =>
  capabilityOf('provider.startReply').run({ model: 'anvil-stub', messages }, ctx);

const awaitReply = async (ctx: CallContext, streamId = 'st-1') =>
  capabilityOf('provider.awaitReply').run({ streamId }, ctx);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('omlx provider extension', () => {
  it('declares its capabilities and settings in the manifest', () => {
    expect(manifest.id).toBe('omlx.provider');
    expect(manifest.contributions.capabilities).toEqual(
      extension.capabilities.map((entry) => entry.descriptor.id),
    );
    expect(manifest.contributions.settings).toEqual([
      { id: 'omlx.provider.settings', title: 'Model provider', order: 2, icon: 'pulse' },
    ]);
    expect(extension.settings).toBeDefined();
  });

  it('provider.listModels lists the chat models with their context sizes', async () => {
    const { calls } = stubFetch([
      () =>
        Response.json({
          object: 'list',
          data: [
            {
              id: 'chat-one',
              object: 'model',
              created: 0,
              owned_by: 'omlx',
              model_type: 'llm',
              max_model_len: 262144,
            },
            {
              id: 'chat-two',
              object: 'model',
              created: 0,
              owned_by: 'omlx',
              model_type: 'vlm',
              max_model_len: 1048576,
            },
            {
              id: 'embed-one',
              object: 'model',
              created: 0,
              owned_by: 'omlx',
              model_type: 'embedding',
              max_model_len: 8192,
            },
            {
              id: 'whisper-large-v3',
              object: 'model',
              created: 0,
              owned_by: 'omlx',
              model_type: 'audio_stt',
              max_model_len: 150000,
            },
          ],
        }),
    ]);
    const result = await capabilityOf('provider.listModels').run({}, contextFor(fakeStream()));
    expect(result).toEqual({
      models: [
        { model: 'chat-one', contextTokens: 262144 },
        { model: 'chat-two', contextTokens: 1048576 },
      ],
    });
    expect(calls[0]?.url).toBe('http://127.0.0.1:8099/v1/models');
  });

  it('provider.listModels names the failure when oMLX does not answer', async () => {
    stubFetch([() => new Response(null, { status: 503 })]);
    await expect(
      capabilityOf('provider.listModels').run({}, contextFor(fakeStream())),
    ).rejects.toThrow(/oMLX answered 503/);
  });

  it('provider.summarise answers the summary the model wrote', async () => {
    const { calls } = stubFetch([
      () =>
        Response.json({
          choices: [{ message: { role: 'assistant', content: '  The summary.  ' } }],
        }),
    ]);
    const result = await capabilityOf('provider.summarise').run(
      { model: 'anvil-stub', prompt: 'Summarise this.' },
      contextFor(fakeStream()),
    );
    expect(result).toEqual({ summary: 'The summary.' });
    expect(calls[0]?.url).toBe('http://127.0.0.1:8099/v1/chat/completions');
    expect(JSON.parse(String(calls[0]?.init.body)).stream).toBe(false);
  });

  it('provider.summarise asks nothing and answers empty when the prompt is empty', async () => {
    const { calls } = stubFetch([]);
    const result = await capabilityOf('provider.summarise').run(
      { model: 'anvil-stub', prompt: '' },
      contextFor(fakeStream()),
    );
    expect(result).toEqual({ summary: '' });
    expect(calls).toHaveLength(0);
  });

  it('provider.summarise answers empty when the call fails, so the compaction falls back', async () => {
    stubFetch([() => new Response(null, { status: 503 })]);
    const result = await capabilityOf('provider.summarise').run(
      { model: 'anvil-stub', prompt: 'Summarise this.' },
      contextFor(fakeStream()),
    );
    expect(result).toEqual({ summary: '' });
  });

  it('provider.startReply answers with the stream before the reply is spoken', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse([
      deltaFrame('Hello'),
      deltaFrame(' there'),
      'data: [DONE]\n\n',
    ]);
    const { calls } = stubFetch([() => response]);
    const ctx = contextFor(stream);

    const started = await start(ctx);
    expect(started).toEqual({ streamId: 'st-1', thinkingStreamId: 'st-think' });
    expect(stream.pushed).toEqual([]);

    release();
    const outcome = await awaitReply(ctx);
    expect(outcome).toEqual({ state: 'completed', text: 'Hello there' });
    expect(stream.pushed).toEqual(['Hello', ' there']);
    expect(stream.closed).toMatchObject({ kind: 'completed', text: 'Hello there' });
    expect(calls[0]?.url).toBe('http://127.0.0.1:8099/v1/chat/completions');
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({
      model: 'anvil-stub',
      messages,
      stream: true,
    });
  });

  it('provider.awaitReply streams the reasoning on its own stream and answers the thought', async () => {
    const stream = fakeStream();
    const thinking = fakeStream('st-think');
    const { response, release } = sseResponse([
      reasoningFrame('Let me weigh '),
      reasoningFrame('the options'),
      deltaFrame('Hi'),
      'data: [DONE]\n\n',
    ]);
    stubFetch([() => response]);
    const ctx = contextFor(stream, { thinking });

    await start(ctx);
    release();
    expect(await awaitReply(ctx)).toEqual({
      state: 'completed',
      text: 'Hi',
      thinking: 'Let me weigh the options',
    });
    expect(thinking.pushed).toEqual(['Let me weigh ', 'the options']);
    expect(stream.pushed).toEqual(['Hi']);
    expect(thinking.closed).toEqual({ kind: 'completed', text: 'Let me weigh the options' });
  });

  it('provider.startReply carries the tools of the plan in the completion request', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse([deltaFrame('Done'), 'data: [DONE]\n\n']);
    const { calls } = stubFetch([() => response]);
    const ctx = contextFor(stream);

    await capabilityOf('provider.startReply').run(
      {
        model: 'anvil-stub',
        messages,
        tools: [
          {
            type: 'function',
            function: { name: 'srv--add', description: 'Adds', parameters: { type: 'object' } },
          },
        ],
      },
      ctx,
    );
    release();
    await awaitReply(ctx);
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({
      tools: [{ type: 'function', function: { name: 'srv--add' } }],
    });
  });

  it('provider.startReply leaves the request without tools when the plan carries none', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse([deltaFrame('Done'), 'data: [DONE]\n\n']);
    const { calls } = stubFetch([() => response]);
    const ctx = contextFor(stream);

    await start(ctx);
    release();
    await awaitReply(ctx);
    expect(JSON.parse(String(calls[0]?.init.body))).not.toHaveProperty('tools');
  });

  it('provider.startReply shapes the tool-call hop the wire expects', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse([deltaFrame('Done'), 'data: [DONE]\n\n']);
    const { calls } = stubFetch([() => response]);
    const ctx = contextFor(stream);

    await capabilityOf('provider.startReply').run(
      {
        model: 'anvil-stub',
        messages: [
          { role: 'user', content: 'Add 1 and 2' },
          {
            role: 'assistant',
            content: '',
            toolCalls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
          },
          { role: 'tool', content: '3', toolCallId: 'call-1' },
        ],
      },
      ctx,
    );
    release();
    await awaitReply(ctx);
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({
      messages: [
        { role: 'user', content: 'Add 1 and 2' },
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'call-1',
              type: 'function',
              function: { name: 'srv--add', arguments: '{"a":1,"b":2}' },
            },
          ],
        },
        { role: 'tool', tool_call_id: 'call-1', content: '3' },
      ],
    });
  });

  it('provider.awaitReply answers the calls when the reply ends with tool calls', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse([
      toolCallFrame({
        index: 0,
        id: 'call-1',
        type: 'function',
        function: { name: 'srv--add', arguments: '' },
      }),
      toolCallFrame({ index: 0, function: { arguments: '{"a":' } }),
      toolCallFrame({ index: 0, function: { arguments: '1,"b":2}' } }),
      'data: [DONE]\n\n',
    ]);
    stubFetch([() => response]);
    const ctx = contextFor(stream);

    await start(ctx);
    release();
    const outcome = await awaitReply(ctx);
    expect(outcome).toEqual({
      state: 'toolCalls',
      text: '',
      calls: [{ id: 'call-1', name: 'srv--add', arguments: { a: 1, b: 2 } }],
    });
  });

  it('provider.awaitReply carries the thought when a reply ends with tool calls', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse([
      reasoningFrame('Which tool?'),
      toolCallFrame({
        index: 0,
        id: 'call-1',
        type: 'function',
        function: { name: 'srv--add', arguments: '{}' },
      }),
      'data: [DONE]\n\n',
    ]);
    stubFetch([() => response]);
    const ctx = contextFor(stream);

    await start(ctx);
    release();
    expect(await awaitReply(ctx)).toEqual({
      state: 'toolCalls',
      text: '',
      thinking: 'Which tool?',
      calls: [{ id: 'call-1', name: 'srv--add', arguments: {} }],
    });
  });

  it('provider.awaitReply keeps the spoken text when a reply speaks and then calls', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse([
      deltaFrame('Let me check'),
      toolCallFrame({
        index: 0,
        id: 'call-9',
        type: 'function',
        function: { name: 'srv--read', arguments: '{}' },
      }),
      'data: [DONE]\n\n',
    ]);
    stubFetch([() => response]);
    const ctx = contextFor(stream);

    await start(ctx);
    release();
    const outcome = await awaitReply(ctx);
    expect(outcome).toMatchObject({ state: 'toolCalls', text: 'Let me check' });
    expect(stream.pushed).toEqual(['Let me check']);
  });

  it('provider.awaitReply answers parallel calls in the order the model gave them', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse([
      toolCallFrame({
        index: 1,
        id: 'call-b',
        type: 'function',
        function: { name: 'srv--b', arguments: '{}' },
      }),
      toolCallFrame({
        index: 0,
        id: 'call-a',
        type: 'function',
        function: { name: 'srv--a', arguments: '{}' },
      }),
      'data: [DONE]\n\n',
    ]);
    stubFetch([() => response]);
    const ctx = contextFor(stream);

    await start(ctx);
    release();
    const outcome = await awaitReply(ctx);
    expect(outcome).toMatchObject({
      state: 'toolCalls',
      calls: [
        { id: 'call-a', name: 'srv--a' },
        { id: 'call-b', name: 'srv--b' },
      ],
    });
  });

  it('reads frames split across reads and pushes each delta as it lands', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse(
      ['data: {"choices":[{"delta":{"content":"Hi"}}]}\n', '\ndata: [DONE]\n\n'],
      { holdLast: true },
    );
    stubFetch([() => response]);
    const ctx = contextFor(stream);
    await start(ctx);
    release();
    expect(await awaitReply(ctx)).toEqual({ state: 'completed', text: 'Hi' });
    expect(stream.pushed).toEqual(['Hi']);
  });

  it('a cancelled reply ends stopped with the words spoken before the stop', async () => {
    const stream = fakeStream();
    const { response } = sseResponse([deltaFrame('Hello'), deltaFrame(' there')], {
      holdLast: true,
    });
    stubFetch([() => response]);
    const ctx = contextFor(stream);
    await start(ctx);
    await expect.poll(() => stream.pushed).toEqual(['Hello']);

    await capabilityOf('provider.stop').run({ streamId: 'st-1' }, ctx);
    expect(await awaitReply(ctx)).toEqual({ state: 'stopped', text: 'Hello' });
    // The registry wrote the terminal; the reply must not close the stream a second time.
    expect(stream.closed).toBeUndefined();
  });

  it('a stopped reply closes the reasoning stream with the thought so far', async () => {
    const stream = fakeStream();
    const thinking = fakeStream('st-think');
    const { response } = sseResponse(
      [reasoningFrame('Hmm'), deltaFrame('Hello'), deltaFrame(' there')],
      { holdLast: true },
    );
    stubFetch([() => response]);
    const ctx = contextFor(stream, { thinking });
    await start(ctx);
    await expect.poll(() => thinking.pushed).toEqual(['Hmm']);

    await capabilityOf('provider.stop').run({ streamId: 'st-1' }, ctx);
    expect(await awaitReply(ctx)).toEqual({ state: 'stopped', text: 'Hello', thinking: 'Hmm' });
    expect(thinking.closed).toEqual({ kind: 'completed', text: 'Hmm' });
    expect(stream.closed).toBeUndefined();
  });

  it('a server error fails the reply and closes the stream failed', async () => {
    const stream = fakeStream();
    const thinking = fakeStream('st-think');
    stubFetch([() => new Response(null, { status: 503 })]);
    const ctx = contextFor(stream, { thinking });
    await start(ctx);
    expect(await awaitReply(ctx)).toEqual({
      state: 'failed',
      text: '',
      reason: 'oMLX answered 503',
    });
    expect(stream.closed).toMatchObject({ kind: 'failed', reason: 'oMLX answered 503' });
    // The reasoning stream ends too, so a view attached to it never waits on a dead reply.
    expect(thinking.closed).toEqual({ kind: 'completed', text: '' });
  });

  it('provider.awaitReply names the stream it has no reply for', async () => {
    const ctx = contextFor(fakeStream());
    await expect(awaitReply(ctx, 'st-none')).rejects.toThrow(
      /no reply is running on stream st-none/,
    );
  });

  it('provider.stop reads the stream from the trigger when the input names none', async () => {
    const stream = fakeStream();
    const ctx = contextFor(stream, { triggerFact: { payload: { streamId: 'st-1' } } });
    expect(await capabilityOf('provider.stop').run({}, ctx)).toEqual({ streamId: 'st-1' });
  });

  it('provider.stop names the failure when no stream is known', async () => {
    await expect(capabilityOf('provider.stop').run({}, contextFor(fakeStream()))).rejects.toThrow(
      /no stream id/,
    );
  });

  it('reads the base URL from the saved settings', async () => {
    const stream = fakeStream();
    const { response, release } = sseResponse(['data: [DONE]\n\n']);
    const { calls } = stubFetch([() => response]);
    release();
    await start(contextFor(stream, { settings: { baseUrl: 'http://127.0.0.1:9100' } }));
    expect(calls[0]?.url).toBe('http://127.0.0.1:9100/v1/chat/completions');
  });
});
