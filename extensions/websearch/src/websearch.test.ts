import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CallContext, FactDto } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension declares no capability "${id}"`);
  return found;
};

// The loopback stack answers like oMLX: HTTP 200 with the outcome in the payload. The
// payload is a record so a test can answer with any shape oMLX might, a failure, or none.
const stack = {
  requests: [] as { path: string; body: unknown }[],
  searchPayload: null as null | Record<string, unknown>,
  fetchPayload: null as null | Record<string, unknown>,
};
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      stack.requests.push({ path: req.url ?? '', body: raw === '' ? undefined : JSON.parse(raw) });
      const payload = req.url === '/v1/web/search' ? stack.searchPayload : stack.fetchPayload;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(payload));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  stack.requests = [];
  stack.searchPayload = { ok: true, provider: 'ddgs', results: [] };
  stack.fetchPayload = {
    ok: true,
    url: 'https://example.test/',
    content: 'page text',
    truncated: false,
  };
});

const contextFor = (facts: FactDto[], settings: { baseUrl: string } = { baseUrl }): CallContext =>
  ({
    settings,
    listFacts: async () => facts,
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  }) as unknown as CallContext;

// The shape the gate freezes. The source is a parameter so a test can forge one: it is the
// only thing telling a decision from a capability's imitation, the type carrying no schema.
const decision = (
  seq: number,
  name: string,
  callArguments: Record<string, unknown>,
  source = 'approval',
): FactDto =>
  ({
    id: `f-ap-${seq}`,
    seq,
    time: '2026-12-11T00:00:00.000Z',
    type: 'approval.approved',
    source,
    traceId: 't-ap',
    spanId: '',
    parentSpanId: '',
    priority: 'normal',
    payload: {
      subject: { kind: 'operation', operationId: 'context.executeTool' },
      payloadSnapshot: { name, arguments: callArguments },
    },
  }) as unknown as FactDto;

describe('websearch extension', () => {
  it('declares its capabilities and both gated tools in the manifest', () => {
    expect(manifest.id).toBe('anvil.websearch');
    expect(manifest.contributions.capabilities).toEqual(
      extension.capabilities.map((entry) => entry.descriptor.id),
    );
    const tools = manifest.contributions.tools ?? [];
    expect(tools.map((tool) => tool.name)).toEqual(['websearch.search', 'websearch.fetchPage']);
    expect(tools.every((tool) => tool.trustClass === 'gated')).toBe(true);
  });

  it('search refuses a call the log holds no decision for, before it reaches the stack', async () => {
    const result = await capabilityOf('websearch.search').run(
      { arguments: { query: 'anvil' } },
      contextFor([]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toMatch(/no approved decision/);
    expect(stack.requests).toHaveLength(0);
  });

  it('search refuses a decision no gate emitted, though its shape is right', async () => {
    const result = await capabilityOf('websearch.search').run(
      { arguments: { query: 'anvil' } },
      contextFor([decision(1, 'websearch.search', { query: 'anvil' }, 'capability')]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toMatch(/no approved decision/);
    expect(stack.requests).toHaveLength(0);
  });

  it('search answers a 200 with no readable body as a failure it can name', async () => {
    stack.searchPayload = null;
    const result = await capabilityOf('websearch.search').run(
      { arguments: { query: 'anvil' } },
      contextFor([decision(1, 'websearch.search', { query: 'anvil' })]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toBe('the stack answered with no readable payload');
  });

  it('search answers the results a decision covers', async () => {
    stack.searchPayload = {
      ok: true,
      provider: 'ddgs',
      results: [
        { title: 'Anvil', url: 'https://anvil.test/', snippet: 'A local desktop core.' },
        { title: 'Other', url: 'https://other.test/', snippet: 'Something else.' },
      ],
    };
    const result = await capabilityOf('websearch.search').run(
      { arguments: { query: 'anvil' } },
      contextFor([decision(1, 'websearch.search', { query: 'anvil' })]),
    );
    expect(result.state).toBe('completed');
    expect(result.text).toContain('1. Anvil — https://anvil.test/');
    expect(result.text).toContain('A local desktop core.');
    expect(result.text).toContain('2. Other');
    expect(stack.requests).toHaveLength(1);
    expect(stack.requests[0]).toMatchObject({ path: '/v1/web/search', body: { query: 'anvil' } });
  });

  it('search answers no results as such', async () => {
    const result = await capabilityOf('websearch.search').run(
      { arguments: { query: 'nothing' } },
      contextFor([decision(1, 'websearch.search', { query: 'nothing' })]),
    );
    expect(result.state).toBe('completed');
    expect(result.text).toBe('No results.');
  });

  it('search relays the failure the stack carried in its payload', async () => {
    stack.searchPayload = {
      ok: false,
      error: {
        code: 'provider_unavailable',
        message: 'the provider is down',
        user_action_required: false,
      },
    };
    const result = await capabilityOf('websearch.search').run(
      { arguments: { query: 'anvil' } },
      contextFor([decision(1, 'websearch.search', { query: 'anvil' })]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toBe('the provider is down');
  });

  it('search refuses a query the decision does not carry', async () => {
    const result = await capabilityOf('websearch.search').run(
      { arguments: { query: 'secret plans' } },
      contextFor([decision(1, 'websearch.search', { query: 'anvil' })]),
    );
    expect(result.state).toBe('failed');
    expect(stack.requests).toHaveLength(0);
  });

  it('fetch refuses a call the log holds no decision for', async () => {
    const result = await capabilityOf('websearch.fetchPage').run(
      { arguments: { url: 'https://example.test/' } },
      contextFor([]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toMatch(/no approved decision/);
    expect(stack.requests).toHaveLength(0);
  });

  it('fetch answers the markdown a decision covers, and says when it truncated', async () => {
    stack.fetchPayload = {
      ok: true,
      url: 'https://example.test/',
      content: '# Page\n\nThe text.',
      truncated: true,
    };
    const result = await capabilityOf('websearch.fetchPage').run(
      { arguments: { url: 'https://example.test/' } },
      contextFor([decision(1, 'websearch.fetchPage', { url: 'https://example.test/' })]),
    );
    expect(result.state).toBe('completed');
    expect(result.text).toContain('# Page');
    expect(result.text).toContain('[page truncated]');
    expect(stack.requests).toHaveLength(1);
    expect(stack.requests[0]).toMatchObject({
      path: '/v1/web/fetch',
      body: { url: 'https://example.test/' },
    });
  });

  it('fetch relays the failure the stack carried in its payload', async () => {
    stack.fetchPayload = {
      ok: false,
      error: { code: 'invalid_url', message: 'the url is not public', user_action_required: false },
    };
    const result = await capabilityOf('websearch.fetchPage').run(
      { arguments: { url: 'http://127.0.0.1/' } },
      contextFor([decision(1, 'websearch.fetchPage', { url: 'http://127.0.0.1/' })]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toBe('the url is not public');
  });

  it('fetch answers a 200 with no readable body as a failure it can name', async () => {
    stack.fetchPayload = null;
    const result = await capabilityOf('websearch.fetchPage').run(
      { arguments: { url: 'https://example.test/' } },
      contextFor([decision(1, 'websearch.fetchPage', { url: 'https://example.test/' })]),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toBe('the stack answered with no readable payload');
  });

  it('a stack that cannot answer reads as a failure', async () => {
    const result = await capabilityOf('websearch.search').run(
      { arguments: { query: 'anvil' } },
      contextFor([decision(1, 'websearch.search', { query: 'anvil' })], {
        baseUrl: 'http://127.0.0.1:1',
      }),
    );
    expect(result.state).toBe('failed');
    expect(result.reason).toMatch(/could not answer/);
  });
});
