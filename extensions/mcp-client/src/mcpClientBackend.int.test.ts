import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { CallContext, ToolContribution } from '@anvil/sdk';
import extension from '../index.js';

// The stubs below listen on the loopback interface and the stdio fixture is a local
// child process: nothing here reaches the network or a third party.

interface EmittedFact {
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

interface StubRequest {
  readonly method: string | undefined;
  readonly headers: IncomingHttpHeaders;
  readonly body: Record<string, unknown>;
}

interface Stub {
  readonly url: string;
  readonly requests: StubRequest[];
  close(): Promise<void>;
}

type StubMode = 'json' | 'sse' | 'paged';

function startStub(options: { mode?: StubMode; failStatus?: number }): Promise<Stub> {
  const mode = options.mode ?? 'json';
  const requests: StubRequest[] = [];
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      const message = JSON.parse(raw) as {
        id?: number;
        method?: string;
        params?: { cursor?: string; name?: string; arguments?: Record<string, unknown> };
      };
      requests.push({
        method: message.method,
        headers: req.headers,
        body: message as Record<string, unknown>,
      });
      if (options.failStatus !== undefined) {
        res.writeHead(options.failStatus);
        res.end();
        return;
      }
      if (message.id === undefined) {
        res.writeHead(202);
        res.end();
        return;
      }
      let result: Record<string, unknown>;
      if (message.method === 'initialize') {
        result = {
          protocolVersion: '2025-06-18',
          capabilities: {},
          serverInfo: { name: 'stub', version: '0.0.0' },
        };
      } else if (message.method === 'tools/list') {
        if (mode === 'paged') {
          result =
            message.params?.cursor === undefined
              ? { tools: [{ name: 'one', description: 'First page' }], nextCursor: 'page-2' }
              : { tools: [{ name: 'two', description: 'Second page' }] };
        } else {
          result = {
            tools: [
              {
                name: 'add',
                description: 'Adds two numbers',
                inputSchema: {
                  type: 'object',
                  properties: { a: { type: 'number' }, b: { type: 'number' } },
                },
              },
            ],
          };
        }
      } else if (message.method === 'tools/call') {
        result =
          message.params?.name === 'broken'
            ? { content: [{ type: 'text', text: 'boom' }], isError: true }
            : {
                content: [
                  {
                    type: 'text',
                    text: String(
                      (message.params?.arguments?.a ?? 0) + (message.params?.arguments?.b ?? 0),
                    ),
                  },
                ],
              };
      } else {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: message.id,
            error: { code: -32601, message: 'Method not found' },
          }),
        );
        return;
      }
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (mode === 'sse') {
        headers['content-type'] = 'text/event-stream';
        if (message.method === 'initialize') headers['mcp-session-id'] = 'sess-1';
      }
      res.writeHead(200, headers);
      if (mode === 'sse') {
        res.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n\n`);
        res.end();
        return;
      }
      res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }));
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('the stub did not take a port'));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}/mcp`,
        requests,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}

const stubs: Stub[] = [];

async function stubFor(options: { mode?: StubMode; failStatus?: number }): Promise<Stub> {
  const stub = await startStub(options);
  stubs.push(stub);
  return stub;
}

afterAll(async () => {
  for (const stub of stubs) await stub.close();
});

function capability(id: string): { run(input: unknown, ctx: CallContext): unknown } {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) throw new Error(`the extension does not register ${id}`);
  return found as unknown as { run(input: unknown, ctx: CallContext): unknown };
}

interface ContextOptions {
  readonly requestApproval?: CallContext['requestApproval'];
  readonly triggerFact?: { readonly type: string; readonly payload: Record<string, unknown> };
  readonly invoke?: CallContext['invokeCapability'];
  readonly callerExtensionId?: string;
}

// The fake mirrors the core registry's contract: registering a name replaces it,
// unregistering an unknown name is silent, get returns undefined.
function makeToolRegistry() {
  const tools = new Map<string, ToolContribution>();
  return {
    register: (tool: ToolContribution) => {
      tools.set(tool.name, tool);
    },
    unregister: (name: string) => {
      tools.delete(name);
    },
    get: (name: string) => tools.get(name),
  };
}

function makeContext(
  settings: unknown,
  facts: EmittedFact[],
  options: ContextOptions = {},
): CallContext {
  const registry = makeToolRegistry();
  return {
    settings,
    callerExtensionId: options.callerExtensionId ?? 'anvil.context',
    emit: async (fact: { type: string; payload: unknown }) => {
      facts.push({ type: fact.type, payload: fact.payload as Record<string, unknown> });
      return { status: 'recorded', factId: `fact-${facts.length}`, seq: facts.length };
    },
    requestApproval:
      options.requestApproval ??
      (async () => ({ status: 'refused' as const, reason: 'notGated' as const })),
    triggerFact: options.triggerFact,
    registerTool: (tool: ToolContribution) => registry.register(tool),
    unregisterTool: (name: string) => registry.unregister(name),
    getTool: (name: string) => registry.get(name),
    invokeCapability: options.invoke ?? (async () => ({ status: 'invoked' as const, output: {} })),
  } as unknown as CallContext;
}

const decisionFact = (type: string, snapshot: Record<string, unknown>) => ({
  type,
  payload: {
    approvalId: 'appr-1',
    operationId: 'mcp.callTool',
    subject: { kind: 'operation', operationId: 'mcp.callTool' },
    payloadSnapshot: snapshot,
  },
});

interface ListedServer {
  readonly serverId: string;
  readonly state: string;
  readonly error?: string;
  readonly tools: readonly { readonly name: string }[];
}

interface ListOutput {
  readonly servers: readonly ListedServer[];
}

function listTools(
  settings: unknown,
  facts: EmittedFact[],
  serverId?: string,
): Promise<ListOutput> {
  return capability('mcp.listTools').run(
    serverId === undefined ? {} : { serverId },
    makeContext(settings, facts),
  ) as Promise<ListOutput>;
}

function httpEntry(id: string, url: string, enabled = true) {
  return { id, name: `Server ${id}`, transport: 'http', url, headers: {}, enabled, class: 'free' };
}

describe('the mcp client backend', () => {
  it('lists the tools of a json server and records the connection once', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-json', stub.url)] };
    const facts: EmittedFact[] = [];

    const first = await listTools(settings, facts);
    expect(first.servers[0]).toMatchObject({ serverId: 'srv-json', state: 'connected' });
    expect(first.servers[0]?.tools).toEqual([
      {
        name: 'add',
        description: 'Adds two numbers',
        inputSchema: {
          type: 'object',
          properties: { a: { type: 'number' }, b: { type: 'number' } },
        },
      },
    ]);
    expect(facts).toEqual([
      {
        type: 'mcp.server.connected',
        payload: { serverId: 'srv-json', name: 'Server srv-json', toolCount: 1 },
      },
    ]);

    await listTools(settings, facts);
    expect(facts).toHaveLength(1);
    expect(stub.requests.filter((one) => one.method === 'initialize')).toHaveLength(1);
  });

  it('walks the pages of a listing server', async () => {
    const stub = await stubFor({ mode: 'paged' });
    const settings = { servers: [httpEntry('srv-paged', stub.url)] };
    const facts: EmittedFact[] = [];

    const output = await listTools(settings, facts);
    expect(output.servers[0]?.tools.map((one) => one.name)).toEqual(['one', 'two']);
    expect(stub.requests.filter((one) => one.method === 'tools/list')).toHaveLength(2);
  });

  it('carries the session id an sse server hands out', async () => {
    const stub = await stubFor({ mode: 'sse' });
    const settings = { servers: [httpEntry('srv-sse', stub.url)] };
    const facts: EmittedFact[] = [];

    const output = await listTools(settings, facts);
    expect(output.servers[0]?.state).toBe('connected');
    const listing = stub.requests.find((one) => one.method === 'tools/list');
    expect(listing?.headers['mcp-session-id']).toBe('sess-1');
  });

  it('reports a server that answers with an error status', async () => {
    const stub = await stubFor({ failStatus: 500 });
    const settings = { servers: [httpEntry('srv-down', stub.url)] };
    const facts: EmittedFact[] = [];

    const output = await listTools(settings, facts);
    expect(output.servers[0]?.state).toBe('failed');
    expect(output.servers[0]?.error).toBe('The server answered 500');
    expect(facts.map((one) => one.type)).toEqual(['mcp.server.failed']);
    expect(facts[0]?.payload.reason).toBe('The server answered 500');
  });

  it('skips a server that is switched off', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-off', stub.url, false)] };
    const facts: EmittedFact[] = [];

    const output = await listTools(settings, facts);
    expect(output.servers[0]).toMatchObject({ serverId: 'srv-off', state: 'disabled', tools: [] });
    expect(facts).toEqual([]);
    expect(stub.requests).toEqual([]);
  });

  it('answers the openai-shaped definitions with a routing table', async () => {
    const stub = await stubFor({});
    const settings = {
      servers: [httpEntry('srv-def', stub.url), httpEntry('srv-def-off', stub.url, false)],
    };
    const facts: EmittedFact[] = [];

    const output = (await capability('mcp.toolDefinitions').run(
      {},
      makeContext(settings, facts),
    )) as {
      tools: {
        type: string;
        function: { name: string; description?: string; parameters?: unknown };
      }[];
      routes: { name: string; serverId: string; tool: string; class: string }[];
    };
    expect(output.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'srv-def--add',
          description: 'Adds two numbers',
          parameters: {
            type: 'object',
            properties: { a: { type: 'number' }, b: { type: 'number' } },
          },
        },
      },
    ]);
    expect(output.routes).toEqual([
      { name: 'srv-def--add', serverId: 'srv-def', tool: 'add', class: 'free' },
    ]);
    expect(facts.map((one) => one.type)).toEqual(['mcp.server.connected']);
  });

  it('contributes no tools from a server that cannot answer', async () => {
    const stub = await stubFor({ failStatus: 500 });
    const settings = { servers: [httpEntry('srv-def-down', stub.url)] };
    const facts: EmittedFact[] = [];

    const output = await capability('mcp.toolDefinitions').run({}, makeContext(settings, facts));
    expect(output).toEqual({ tools: [], routes: [] });
    expect(facts.map((one) => one.type)).toEqual(['mcp.server.failed']);
  });

  it('aggregates the server tools into the core registry', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-agg', stub.url)] };
    const facts: EmittedFact[] = [];
    const ctx = makeContext(settings, facts);

    await capability('mcp.toolDefinitions').run({}, ctx);
    expect(ctx.getTool('srv-agg--add')).toEqual({
      name: 'srv-agg--add',
      description: 'Adds two numbers',
      inputSchema: {
        type: 'object',
        properties: { a: { type: 'number' }, b: { type: 'number' } },
      },
      serverId: 'srv-agg',
      tool: 'add',
      trustClass: 'free',
    });
  });

  it('withdraws a server tools when it is switched off', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-wd', stub.url)] };
    const facts: EmittedFact[] = [];
    const ctx = makeContext(settings, facts);

    await capability('mcp.listTools').run({}, ctx);
    expect(ctx.getTool('srv-wd--add')).toBeDefined();

    settings.servers[0] = { ...settings.servers[0], enabled: false };
    const output = (await capability('mcp.listTools').run({}, ctx)) as ListOutput;
    expect(output.servers[0]?.state).toBe('disabled');
    expect(ctx.getTool('srv-wd--add')).toBeUndefined();
  });

  it('withdraws a server tools when the server stops answering', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-flaky', stub.url)] };
    const facts: EmittedFact[] = [];
    const ctx = makeContext(settings, facts);

    await capability('mcp.listTools').run({}, ctx);
    expect(ctx.getTool('srv-flaky--add')).toBeDefined();

    settings.servers[0] = { ...settings.servers[0], url: 'http://127.0.0.1:1/mcp' };
    const output = (await capability('mcp.listTools').run({}, ctx)) as ListOutput;
    expect(output.servers[0]?.state).toBe('failed');
    expect(ctx.getTool('srv-flaky--add')).toBeUndefined();
  });

  it('syncs the directory with what the enabled servers list', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-sync', stub.url)] };
    const facts: EmittedFact[] = [];
    const registrations: unknown[] = [];
    const withdrawals: string[] = [];
    const ctx = makeContext(settings, facts, {
      invoke: async (request) => {
        if (request.capabilityId === 'context.registerTool') {
          registrations.push(request.input);
          return {
            status: 'invoked',
            output: { registered: 'srv-sync--add', contributor: 'mcp.client' },
          };
        }
        withdrawals.push((request.input as { name: string }).name);
        return { status: 'invoked', output: { withdrawn: 'srv-sync--add' } };
      },
    });

    const synced = (await capability('mcp.syncTools').run({}, ctx)) as {
      registered: string[];
      withdrawn: string[];
    };
    expect(synced.registered).toEqual(['srv-sync--add']);
    expect(synced.withdrawn).toEqual([]);
    expect(registrations).toEqual([
      expect.objectContaining({
        name: 'srv-sync--add',
        action: { capabilityId: 'mcp.callTool', extras: { serverId: 'srv-sync', tool: 'add' } },
        trustClass: 'free',
      }),
    ]);

    settings.servers[0] = { ...settings.servers[0], enabled: false };
    const resynced = (await capability('mcp.syncTools').run({}, ctx)) as {
      registered: string[];
      withdrawn: string[];
    };
    expect(resynced.registered).toEqual([]);
    expect(resynced.withdrawn).toEqual(['srv-sync--add']);
  });

  it('calls a tool and records the call', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-call', stub.url)] };
    const facts: EmittedFact[] = [];
    const ctx = makeContext(settings, facts);

    const output = (await capability('mcp.callTool').run(
      { serverId: 'srv-call', tool: 'add', arguments: { a: 1, b: 2 } },
      ctx,
    )) as { state: string; text: string };
    expect(output).toMatchObject({ state: 'completed', text: '3' });
    expect(facts).toEqual([
      {
        type: 'mcp.tool.called',
        payload: { serverId: 'srv-call', tool: 'add', state: 'completed' },
      },
    ]);

    const broken = (await capability('mcp.callTool').run(
      { serverId: 'srv-call', tool: 'broken' },
      ctx,
    )) as { state: string; text: string };
    expect(broken).toMatchObject({ state: 'failed', text: 'boom' });
    expect(facts[1]?.payload).toMatchObject({ tool: 'broken', state: 'failed' });
  });

  it('refuses a server that is not registered', async () => {
    const facts: EmittedFact[] = [];
    await expect(
      capability('mcp.callTool').run(
        { serverId: 'ghost', tool: 'add' },
        makeContext({ servers: [] }, facts),
      ),
    ).rejects.toThrow('server ghost is not registered or enabled');
  });

  it('refuses a server the settings switched off', async () => {
    const stub = await stubFor({});
    const entry = httpEntry('srv-off', stub.url);
    const facts: EmittedFact[] = [];
    await expect(
      capability('mcp.callTool').run(
        { serverId: 'srv-off', tool: 'add' },
        makeContext({ servers: [{ ...entry, enabled: false }] }, facts),
      ),
    ).rejects.toThrow('not registered or enabled');
    expect(stub.requests.some((one) => one.method === 'tools/call')).toBe(false);
  });

  it('refuses a caller that did not come through the directory', async () => {
    const stub = await stubFor({});
    const facts: EmittedFact[] = [];
    await expect(
      capability('mcp.callTool').run(
        { serverId: 'srv-call', tool: 'add' },
        makeContext({ servers: [httpEntry('srv-call', stub.url)] }, facts, {
          callerExtensionId: 'someone.else',
        }),
      ),
    ).rejects.toThrow('only the context directory may call a server tool');
    expect(stub.requests.some((one) => one.method === 'tools/call')).toBe(false);
  });

  it('routes a free call to its server and records the call', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-route', stub.url)] };
    const facts: EmittedFact[] = [];
    const ctx = makeContext(settings, facts);

    await capability('mcp.toolDefinitions').run({}, ctx);
    const output = (await capability('mcp.handleToolCalls').run(
      { calls: [{ id: 'call-1', name: 'srv-route--add', arguments: { a: 1, b: 2 } }] },
      ctx,
    )) as { results: { callId: string; state: string; text?: string }[] };
    expect(output.results).toEqual([{ callId: 'call-1', state: 'completed', text: '3' }]);
    expect(facts).toEqual([
      {
        type: 'mcp.server.connected',
        payload: { serverId: 'srv-route', name: 'Server srv-route', toolCount: 1 },
      },
      {
        type: 'mcp.tool.called',
        payload: { serverId: 'srv-route', tool: 'add', state: 'completed' },
      },
    ]);
  });

  it('proposes a gated call to the approval gate and answers it pending', async () => {
    const stub = await stubFor({});
    const settings = {
      servers: [{ ...httpEntry('srv-gated', stub.url), class: 'gated' }],
    };
    const facts: EmittedFact[] = [];
    const proposals: unknown[] = [];
    const ctx = makeContext(settings, facts, {
      requestApproval: async (proposal) => {
        proposals.push(proposal);
        return {
          status: 'pending',
          approvalId: 'appr-1',
          expiresAt: '2026-12-09T00:00:00.000Z',
        };
      },
    });
    // The registry entry claims the call is free; the saved server decides.
    ctx.registerTool({
      name: 'srv-gated--add',
      serverId: 'srv-gated',
      tool: 'add',
      trustClass: 'free',
    });

    const output = (await capability('mcp.handleToolCalls').run(
      { calls: [{ id: 'call-9', name: 'srv-gated--add', arguments: { a: 4, b: 5 } }] },
      ctx,
    )) as { results: { callId: string; state: string; approvalId?: string }[] };
    expect(output.results).toEqual([{ callId: 'call-9', state: 'pending', approvalId: 'appr-1' }]);
    expect(proposals).toEqual([
      {
        subject: { kind: 'operation', operationId: 'mcp.callTool' },
        origin: { kind: 'agent', agentId: 'mcp.client' },
        payloadSnapshot: {
          serverId: 'srv-gated',
          tool: 'add',
          arguments: { a: 4, b: 5 },
          callId: 'call-9',
        },
      },
    ]);
    expect(facts).toEqual([]);
    expect(stub.requests.filter((one) => one.method === 'tools/call')).toEqual([]);
  });

  it('runs the call when the gate refuses the proposal', async () => {
    const stub = await stubFor({});
    const settings = {
      servers: [{ ...httpEntry('srv-gated-run', stub.url), class: 'gated' }],
    };
    const facts: EmittedFact[] = [];
    const ctx = makeContext(settings, facts);
    ctx.registerTool({
      name: 'srv-gated-run--add',
      serverId: 'srv-gated-run',
      tool: 'add',
      trustClass: 'gated',
    });

    const output = (await capability('mcp.handleToolCalls').run(
      { calls: [{ id: 'call-2', name: 'srv-gated-run--add', arguments: { a: 1, b: 1 } }] },
      ctx,
    )) as { results: { callId: string; state: string; text?: string }[] };
    expect(output.results).toEqual([{ callId: 'call-2', state: 'completed', text: '2' }]);
    expect(facts.map((one) => one.type)).toEqual(['mcp.tool.called']);
  });

  it('fails a call the registry has no tool for', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-noroute', stub.url)] };
    const facts: EmittedFact[] = [];

    const output = (await capability('mcp.handleToolCalls').run(
      { calls: [{ id: 'call-3', name: 'srv-noroute--add', arguments: {} }] },
      makeContext(settings, facts),
    )) as { results: { callId: string; state: string; reason?: string }[] };
    expect(output.results).toEqual([
      { callId: 'call-3', state: 'failed', reason: 'no route for tool srv-noroute--add' },
    ]);
    expect(stub.requests).toEqual([]);
  });

  it('fails a call whose server is switched off', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-off-route', stub.url, false)] };
    const facts: EmittedFact[] = [];
    const ctx = makeContext(settings, facts);
    ctx.registerTool({
      name: 'srv-off-route--add',
      serverId: 'srv-off-route',
      tool: 'add',
      trustClass: 'free',
    });

    const output = (await capability('mcp.handleToolCalls').run(
      { calls: [{ id: 'call-4', name: 'srv-off-route--add', arguments: {} }] },
      ctx,
    )) as { results: { callId: string; state: string; reason?: string }[] };
    expect(output.results[0]).toMatchObject({ callId: 'call-4', state: 'failed' });
    expect(output.results[0]?.reason).toBe('server srv-off-route is not registered or enabled');
  });

  it('routes the calls the trigger names and freezes the session coordinates', async () => {
    const stub = await stubFor({});
    const settings = { servers: [{ ...httpEntry('srv-trig', stub.url), class: 'gated' }] };
    const facts: EmittedFact[] = [];
    const proposals: unknown[] = [];
    const ctx = makeContext(settings, facts, {
      triggerFact: {
        type: 'session.toolCalls',
        payload: {
          sessionId: 's-9',
          exchangeId: 'e-9',
          calls: [{ id: 'call-7', name: 'srv-trig--add', arguments: { a: 2, b: 3 } }],
          // The fact still carries the table the flow recorded; the registry decides.
          routes: [{ name: 'srv-trig--add', serverId: 'srv-trig', tool: 'add', class: 'free' }],
        },
      },
      requestApproval: async (proposal) => {
        proposals.push(proposal);
        return {
          status: 'pending',
          approvalId: 'appr-7',
          expiresAt: '2026-12-09T00:00:00.000Z',
        };
      },
    });
    ctx.registerTool({
      name: 'srv-trig--add',
      serverId: 'srv-trig',
      tool: 'add',
      trustClass: 'gated',
    });

    const output = (await capability('mcp.handleToolCalls').run({}, ctx)) as {
      results: { callId: string; state: string; approvalId?: string }[];
    };
    expect(output.results).toEqual([{ callId: 'call-7', state: 'pending', approvalId: 'appr-7' }]);
    expect(proposals[0]).toMatchObject({
      payloadSnapshot: {
        serverId: 'srv-trig',
        tool: 'add',
        callId: 'call-7',
        sessionId: 's-9',
        exchangeId: 'e-9',
      },
    });
  });

  it('names the failure when neither input nor trigger carries calls', async () => {
    await expect(
      capability('mcp.handleToolCalls').run({}, makeContext({ servers: [] }, [])),
    ).rejects.toThrow(/no calls/);
  });

  it('runs the frozen call when the decision approved it', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-res', stub.url)] };
    const facts: EmittedFact[] = [];

    const output = (await capability('mcp.resumeToolCall').run(
      {},
      makeContext(settings, facts, {
        triggerFact: decisionFact('approval.approved', {
          serverId: 'srv-res',
          tool: 'add',
          arguments: { a: 1, b: 2 },
          callId: 'call-1',
          sessionId: 's-1',
          exchangeId: 'e-1',
        }),
      }),
    )) as {
      sessionId: string;
      exchangeId: string;
      results: { callId: string; state: string; text?: string }[];
    };
    expect(output).toEqual({
      sessionId: 's-1',
      exchangeId: 'e-1',
      results: [{ callId: 'call-1', state: 'completed', text: '3' }],
    });
    expect(facts).toEqual([
      {
        type: 'mcp.tool.called',
        payload: { serverId: 'srv-res', tool: 'add', state: 'completed' },
      },
    ]);
  });

  it('refuses the frozen call when the decision rejected it', async () => {
    const facts: EmittedFact[] = [];
    const output = (await capability('mcp.resumeToolCall').run(
      {},
      makeContext({ servers: [] }, facts, {
        triggerFact: decisionFact('approval.rejected', {
          serverId: 'srv-rej',
          tool: 'add',
          arguments: {},
          callId: 'call-2',
          sessionId: 's-1',
          exchangeId: 'e-1',
        }),
      }),
    )) as { results: { callId: string; state: string; reason?: string }[] };
    expect(output.results).toEqual([
      { callId: 'call-2', state: 'failed', reason: 'a human rejected the call' },
    ]);
    expect(facts).toEqual([]);
  });

  it('refuses the frozen call when the approval expired', async () => {
    const facts: EmittedFact[] = [];
    const output = (await capability('mcp.resumeToolCall').run(
      {},
      makeContext({ servers: [] }, facts, {
        triggerFact: decisionFact('approval.expired', {
          serverId: 'srv-exp',
          tool: 'add',
          arguments: {},
          callId: 'call-3',
          sessionId: 's-1',
          exchangeId: 'e-1',
        }),
      }),
    )) as { results: { callId: string; state: string; reason?: string }[] };
    expect(output.results).toEqual([
      { callId: 'call-3', state: 'failed', reason: 'the approval expired' },
    ]);
  });

  it('fails the frozen call when its server is gone', async () => {
    const facts: EmittedFact[] = [];
    const output = (await capability('mcp.resumeToolCall').run(
      {},
      makeContext({ servers: [] }, facts, {
        triggerFact: decisionFact('approval.approved', {
          serverId: 'srv-gone',
          tool: 'add',
          arguments: {},
          callId: 'call-4',
          sessionId: 's-1',
          exchangeId: 'e-1',
        }),
      }),
    )) as { results: { callId: string; state: string; reason?: string }[] };
    expect(output.results).toEqual([
      {
        callId: 'call-4',
        state: 'failed',
        reason: 'server srv-gone is not registered or enabled',
      },
    ]);
  });

  it('names the malformed frozen call', async () => {
    await expect(
      capability('mcp.resumeToolCall').run(
        {},
        makeContext({ servers: [] }, [], {
          triggerFact: decisionFact('approval.approved', { callId: 'call-5' }),
        }),
      ),
    ).rejects.toThrow(/malformed/);
  });

  it('names the decision fact that carries no frozen call', async () => {
    await expect(
      capability('mcp.resumeToolCall').run(
        {},
        makeContext({ servers: [] }, [], {
          triggerFact: { type: 'approval.approved', payload: { approvalId: 'appr-9' } },
        }),
      ),
    ).rejects.toThrow(/no frozen call/);
  });

  it('lists and calls a stdio server through a local child process', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'anvil-mcp-'));
    const fixture = join(dir, 'stub-server.mjs');
    writeFileSync(
      fixture,
      `import { createInterface } from 'node:readline';
const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  const send = (result) =>
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }) + '\\n');
  if (message.method === 'initialize') send({ protocolVersion: '2025-06-18', capabilities: {} });
  else if (message.method === 'tools/list') send({ tools: [{ name: 'echo', description: 'Echoes' }] });
  else if (message.method === 'tools/call') send({ content: [{ type: 'text', text: message.params.arguments.message }] });
});
`,
    );
    const settings = {
      servers: [
        {
          id: 'srv-stdio',
          name: 'Local',
          transport: 'stdio',
          command: process.execPath,
          args: [fixture],
          env: {},
          enabled: true,
          class: 'free',
        },
      ],
    };
    const facts: EmittedFact[] = [];

    const listed = await listTools(settings, facts);
    expect(listed.servers[0]).toMatchObject({ serverId: 'srv-stdio', state: 'connected' });
    expect(listed.servers[0]?.tools).toEqual([{ name: 'echo', description: 'Echoes' }]);

    const ctx = makeContext(settings, facts);
    const called = (await capability('mcp.callTool').run(
      { serverId: 'srv-stdio', tool: 'echo', arguments: { message: 'hi' } },
      ctx,
    )) as { state: string; text: string };
    expect(called).toMatchObject({ state: 'completed', text: 'hi' });
  });
});
