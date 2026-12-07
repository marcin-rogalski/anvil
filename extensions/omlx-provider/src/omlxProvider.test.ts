import type { CallContext, StreamOutcome } from '@anvil/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) {
    throw new Error(`the extension declares no capability "${id}"`);
  }
  return found;
};

const listModels = capabilityOf('provider.listModels');
const describeModel = capabilityOf('provider.describeModel');
const chat = capabilityOf('provider.chat');

const omlxModels = [
  { id: 'Qwen3-VL-Embedding-2B-4bit', model_type: 'embedding', max_model_len: 262144 },
  { id: 'Qwen3.8-flash-next', model_type: 'llm', max_model_len: 262144 },
  { id: 'Qwen4-35B-A3B-oQ6e-mtp', model_type: 'vlm', max_model_len: 1048576 },
];

const modelsResponse = (models: unknown[]) => ({
  ok: true,
  status: 200,
  json: async () => ({ object: 'list', data: models }),
});

const sseResponse = (chunks: string[]) => ({
  ok: true,
  status: 200,
  body: (async function* () {
    for (const chunk of chunks) {
      yield new TextEncoder().encode(chunk);
    }
  })(),
});

const streamFor = () => {
  const pushed: string[] = [];
  const closed: StreamOutcome[] = [];
  return {
    pushed,
    closed,
    stream: {
      streamId: 'stream-1',
      push: (chunk: string) => {
        pushed.push(chunk);
      },
      close: async (outcome: StreamOutcome) => {
        closed.push(outcome);
      },
    },
  };
};

const contextFor = (options: {
  settings?: unknown;
  stream?: {
    streamId: string;
    push: (chunk: string) => void;
    close: (outcome: StreamOutcome) => Promise<void>;
  };
  signal?: AbortSignal;
}): CallContext => ({
  traceId: 'trace-test',
  capabilityId: 'provider.chat',
  triggerFact: undefined,
  signal: options.signal ?? new AbortController().signal,
  settings: options.settings,
  openStream: async () => {
    if (options.stream === undefined) {
      throw new Error('openStream is never used by this capability');
    }
    return options.stream;
  },
  attach: () => {
    throw new Error('attach is never used by this capability');
  },
  emit: async () => ({ status: 'rejected', reason: 'unused' }),
  broadcast: () => {},
  listFacts: async () => [],
  provide: () => {},
  use: async () => undefined,
  set: () => {},
  get: () => undefined,
  logger: { info: () => {}, warn: () => {}, error: () => {} },
});

describe('the omlx provider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists every oMLX model as a context profile', async () => {
    const fetchMock = vi.fn(async () => modelsResponse(omlxModels));
    vi.stubGlobal('fetch', fetchMock);

    const output = await listModels.run(
      {},
      contextFor({ settings: { baseUrl: 'http://127.0.0.1:8099' } }),
    );

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8099/v1/models');
    expect(output).toEqual({
      models: omlxModels.map((model) => ({
        model: model.id,
        modelRef: 'provider.chat',
        contextWindow: model.max_model_len,
        capabilities: [model.model_type],
        preferences: {},
      })),
    });
  });

  it('falls back to the local default when nothing is saved', async () => {
    const fetchMock = vi.fn(async () => modelsResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    await listModels.run({}, contextFor({}));

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8099/v1/models');
  });

  it('describes one model and refuses an unknown one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => modelsResponse(omlxModels)),
    );

    const profile = await describeModel.run({ model: 'Qwen3.8-flash-next' }, contextFor({}));
    expect(profile).toEqual({
      model: 'Qwen3.8-flash-next',
      modelRef: 'provider.chat',
      contextWindow: 262144,
      capabilities: ['llm'],
      preferences: {},
    });

    await expect(describeModel.run({ model: 'no-such-model' }, contextFor({}))).rejects.toThrow(
      'oMLX serves no model "no-such-model"',
    );
  });

  it('streams the completion, pushing deltas and closing completed', async () => {
    const fetchMock = vi.fn(async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":" world"}}]}\n\n',
        'data: [DONE]\n\n',
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { pushed, closed, stream } = streamFor();
    const plan = { model: 'Qwen3.8-flash-next', messages: [{ role: 'user', content: 'hi' }] };

    const output = await chat.run(
      { plan, modelRef: 'provider.chat' },
      contextFor({ settings: { baseUrl: 'http://127.0.0.1:8099' }, stream }),
    );

    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8099/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: plan.model, messages: plan.messages, stream: true }),
      signal: expect.any(AbortSignal),
    });
    expect(pushed).toEqual(['Hello', ' world']);
    expect(closed).toEqual([{ kind: 'completed', text: 'Hello world' }]);
    expect(output).toEqual({
      streamId: 'stream-1',
      text: 'Hello world',
      modelRef: 'provider.chat',
    });
  });

  it('reassembles a delta split across chunks', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponse([
          'data: {"choices":[{"delta":{"cont',
          'ent":"Hel',
          'lo"}}]}\n\ndata: [DONE]\n\n',
        ]),
      ),
    );
    const { pushed, closed, stream } = streamFor();

    await chat.run(
      { plan: { model: 'Qwen3.8-flash-next', messages: [] }, modelRef: 'provider.chat' },
      contextFor({ stream }),
    );

    expect(pushed).toEqual(['Hello']);
    expect(closed).toEqual([{ kind: 'completed', text: 'Hello' }]);
  });

  it('leaves the terminal to the registry when the run is cancelled', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        body: (async function* () {
          yield new TextEncoder().encode('data: {"choices":[{"delta":{"content":"par"}}]}\n\n');
          controller.abort();
          throw new DOMException('This operation was aborted', 'AbortError');
        })(),
      })),
    );
    const { pushed, closed, stream } = streamFor();

    const output = await chat.run(
      { plan: { model: 'Qwen3.8-flash-next', messages: [] }, modelRef: 'provider.chat' },
      contextFor({ stream, signal: controller.signal }),
    );

    expect(pushed).toEqual(['par']);
    expect(closed).toEqual([]);
    expect(output).toEqual({ streamId: 'stream-1', text: 'par', modelRef: 'provider.chat' });
  });

  it('closes failed and rethrows when the provider errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 503 })),
    );
    const { closed, stream } = streamFor();

    await expect(
      chat.run(
        { plan: { model: 'Qwen3.8-flash-next', messages: [] }, modelRef: 'provider.chat' },
        contextFor({ stream }),
      ),
    ).rejects.toThrow('oMLX answered 503');
    expect(closed).toEqual([
      { kind: 'failed', error: 'oMLX answered 503', reason: 'providerError' },
    ]);
  });
});
