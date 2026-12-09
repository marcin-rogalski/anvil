import type { CallContext, StreamProducer } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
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

function fakeStream(): FakeStream {
  const pushed: string[] = [];
  let resolveTerminated: () => void = () => {};
  let closed: FakeStream['closed'];
  const producer: StreamProducer = {
    streamId: 'st-1',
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
    cancel: async (reason: string) => {
      closed = { kind: 'aborted', text: pushed.join(''), reason };
      resolveTerminated();
    },
  };
}

function contextFor(stream: FakeStream, options: { triggerFact?: unknown } = {}): CallContext {
  return {
    openStream: async () => stream.producer,
    attach: async function* () {
      for (const chunk of stream.pushed) yield chunk;
    },
    cancel: async () => {
      await stream.cancel('the person stopped the reply');
    },
    triggerFact: options.triggerFact,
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

const messages = [
  { role: 'system', content: 'persona' },
  { role: 'user', content: 'Hello there' },
];

describe('provider extension', () => {
  it('declares its capabilities in the manifest', () => {
    expect(manifest.id).toBe('anvil.provider');
    expect(manifest.contributions.capabilities).toEqual(
      extension.capabilities.map((entry) => entry.descriptor.id),
    );
  });

  it('provider.startReply answers with the stream before the reply is spoken', async () => {
    const stream = fakeStream();
    const ctx = contextFor(stream);
    const started = await capabilityOf('provider.startReply').run(
      { model: 'anvil-stub', messages },
      ctx,
    );
    expect(started).toEqual({ streamId: 'st-1' });
    expect(stream.pushed).toEqual([]);
    expect(stream.closed).toBeUndefined();
    const outcome = await capabilityOf('provider.awaitReply').run({ streamId: 'st-1' }, ctx);
    expect(outcome).toEqual({ state: 'completed', text: stream.pushed.join('') });
    expect(outcome.text).toContain('Hello there');
    expect(stream.closed).toMatchObject({ kind: 'completed', text: outcome.text });
  });

  it('a stopped reply ends stopped with the words spoken before the stop', async () => {
    const stream = fakeStream();
    const ctx = contextFor(stream);
    await capabilityOf('provider.startReply').run({ model: 'anvil-stub', messages }, ctx);
    await expect.poll(() => stream.pushed.length).toBeGreaterThan(1);
    await capabilityOf('provider.stop').run({ streamId: 'st-1' }, ctx);
    const spokenAtStop = stream.pushed.join('');
    const outcome = await capabilityOf('provider.awaitReply').run({ streamId: 'st-1' }, ctx);
    expect(outcome).toEqual({ state: 'stopped', text: spokenAtStop });
    expect(stream.pushed.join('')).toBe(spokenAtStop);
    expect(stream.closed).toMatchObject({ kind: 'aborted' });
  });

  it('provider.awaitReply names the stream it has no reply for', async () => {
    await expect(
      capabilityOf('provider.awaitReply').run({ streamId: 'st-none' }, contextFor(fakeStream())),
    ).rejects.toThrow(/no reply is running on stream st-none/);
  });

  it('provider.stop reads the stream from the trigger when the input names none', async () => {
    const stream = fakeStream();
    const result = await capabilityOf('provider.stop').run(
      {},
      contextFor(stream, { triggerFact: { payload: { streamId: 'st-1' } } }),
    );
    expect(result).toEqual({ streamId: 'st-1' });
    expect(stream.closed).toMatchObject({ kind: 'aborted' });
  });

  it('provider.stop names the session-less failure when no stream is known', async () => {
    const stream = fakeStream();
    await expect(capabilityOf('provider.stop').run({}, contextFor(stream))).rejects.toThrow(
      /no stream id/,
    );
  });
});
