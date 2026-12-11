import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { CallContext } from '@anvil/sdk';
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
  readonly triggerFact?: { readonly type: string; readonly payload: Record<string, unknown> };
  readonly invoke?: CallContext['invokeCapability'];
  readonly callerExtensionId?: string;
  readonly listFacts?: CallContext['listFacts'];
}

function makeContext(
  settings: unknown,
  facts: EmittedFact[],
  options: ContextOptions = {},
): CallContext {
  return {
    settings,
    callerExtensionId: options.callerExtensionId ?? 'anvil.context',
    emit: async (fact: { type: string; payload: unknown }) => {
      facts.push({ type: fact.type, payload: fact.payload as Record<string, unknown> });
      return { status: 'recorded', factId: `fact-${facts.length}`, seq: facts.length };
    },
    triggerFact: options.triggerFact,
    invokeCapability: options.invoke ?? (async () => ({ status: 'invoked' as const, output: {} })),
    listFacts: options.listFacts ?? (async () => []),
  } as unknown as CallContext;
}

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

  it('withdraws the names a mid-sync refusal would leave untracked', async () => {
    const stub = await stubFor({ mode: 'paged' });
    const settings = { servers: [httpEntry('srv-collide', stub.url)] };
    const facts: EmittedFact[] = [];
    const withdrawn: string[] = [];
    const ctx = makeContext(settings, facts, {
      invoke: async (request) => {
        const name = (request.input as { name: string }).name;
        if (request.capabilityId === 'context.registerTool') {
          if (name === 'srv-collide--two') {
            return { status: 'rejected' as const, reason: `tool ${name} belongs to other.ext` };
          }
          return {
            status: 'invoked' as const,
            output: { registered: name, contributor: 'mcp.client' },
          };
        }
        withdrawn.push(name);
        return { status: 'invoked' as const, output: { withdrawn: name } };
      },
    });

    await expect(capability('mcp.syncTools').run({}, ctx)).rejects.toThrow(
      'the directory refused srv-collide--two',
    );
    // The name registered before the refusal is withdrawn again, so the directory and
    // directoryNames agree and a later sync cannot leave it standing untracked.
    expect(withdrawn).toEqual(['srv-collide--one']);
  });

  it('keeps a name tracked when the withdraw of it is refused', async () => {
    const stub = await stubFor({});
    const settings = { servers: [httpEntry('srv-w', stub.url)] };
    const facts: EmittedFact[] = [];
    const withdrawn: string[] = [];
    const registerCtx = makeContext(settings, facts, {
      invoke: async (request) => {
        if (request.capabilityId === 'context.registerTool') {
          return {
            status: 'invoked' as const,
            output: { registered: 'srv-w--add', contributor: 'mcp.client' },
          };
        }
        return { status: 'invoked' as const, output: {} };
      },
    });
    await capability('mcp.syncTools').run({}, registerCtx);

    // The server is switched off, so the sync withdraws 'srv-w--add'; the directory
    // refuses, and the name must stay tracked for the next sync to try again.
    settings.servers[0] = { ...settings.servers[0], enabled: false };
    const refuseCtx = makeContext(settings, facts, {
      invoke: async () => ({
        status: 'invoked' as const,
        output: { reason: 'srv-w--add belongs to other.ext' },
      }),
    });
    await expect(capability('mcp.syncTools').run({}, refuseCtx)).rejects.toThrow(
      'the directory refused to withdraw srv-w--add',
    );
    // Still tracked: the next sync attempts the withdraw again instead of forgetting it.
    await expect(capability('mcp.syncTools').run({}, refuseCtx)).rejects.toThrow(
      'the directory refused to withdraw srv-w--add',
    );

    // Let the withdraw take, so the name leaves directoryNames and the suite stays clean.
    const cleanCtx = makeContext(settings, facts, {
      invoke: async (request) => {
        if (request.capabilityId === 'context.withdrawTool') {
          withdrawn.push((request.input as { name: string }).name);
        }
        return { status: 'invoked' as const, output: {} };
      },
    });
    await capability('mcp.syncTools').run({}, cleanCtx);
    expect(withdrawn).toContain('srv-w--add');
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

  it('refuses a gated server a call carries no approved decision for', async () => {
    const stub = await stubFor({});
    const settings = { servers: [{ ...httpEntry('srv-gated', stub.url), class: 'gated' }] };
    const facts: EmittedFact[] = [];

    await expect(
      capability('mcp.callTool').run(
        { serverId: 'srv-gated', tool: 'add', arguments: { a: 1, b: 2 } },
        makeContext(settings, facts),
      ),
    ).rejects.toThrow('srv-gated is gated and srv-gated--add has no approved decision');
    expect(stub.requests.some((one) => one.method === 'tools/call')).toBe(false);
  });

  it('calls a gated server once the log holds a decision for this exact call', async () => {
    const stub = await stubFor({});
    const settings = { servers: [{ ...httpEntry('srv-gated', stub.url), class: 'gated' }] };
    const facts: EmittedFact[] = [];
    const decision = {
      source: 'approval',
      type: 'approval.approved',
      payload: {
        subject: { kind: 'operation', operationId: 'context.executeTool' },
        payloadSnapshot: { name: 'srv-gated--add', arguments: { a: 1, b: 2 } },
      },
    };
    const ctx = makeContext(settings, facts, { listFacts: async () => [decision] });

    const output = (await capability('mcp.callTool').run(
      { serverId: 'srv-gated', tool: 'add', arguments: { a: 1, b: 2 } },
      ctx,
    )) as { state: string; text: string };
    expect(output).toMatchObject({ state: 'completed', text: '3' });
  });

  it('refuses a gated server when the decision froze different arguments', async () => {
    const stub = await stubFor({});
    const settings = { servers: [{ ...httpEntry('srv-gated', stub.url), class: 'gated' }] };
    const facts: EmittedFact[] = [];
    const decision = {
      source: 'approval',
      type: 'approval.approved',
      payload: {
        subject: { kind: 'operation', operationId: 'context.executeTool' },
        payloadSnapshot: { name: 'srv-gated--add', arguments: { a: 9, b: 9 } },
      },
    };
    const ctx = makeContext(settings, facts, { listFacts: async () => [decision] });

    await expect(
      capability('mcp.callTool').run(
        { serverId: 'srv-gated', tool: 'add', arguments: { a: 1, b: 2 } },
        ctx,
      ),
    ).rejects.toThrow('has no approved decision');
    expect(stub.requests.some((one) => one.method === 'tools/call')).toBe(false);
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
