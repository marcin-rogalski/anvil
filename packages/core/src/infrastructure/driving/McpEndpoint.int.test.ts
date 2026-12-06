import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import type { Flow } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { composedDriven } from '../../composedDriven';
import { composedUsecases } from '../../composedUsecases';
import { HttpListener } from '../driven/HttpListener';
import { McpEndpoint } from './McpEndpoint';

/** The v1 surface: capabilities, flows, log, events, extensions, schedules, approvals. */
const V1_TOOL_NAMES = [
  'approvals.decide',
  'approvals.list',
  'capabilities.invoke',
  'capabilities.list',
  'events.emit',
  'extensions.getSettings',
  'extensions.list',
  'extensions.saveSettings',
  'flows.cancel',
  'flows.getRevision',
  'flows.list',
  'flows.run',
  'flows.save',
  'log.getTrace',
  'log.query',
  'schedules.list',
  'schedules.runNow',
].sort();

const DEMO_FLOW: Flow = {
  id: 'demo.mcp-flow',
  name: 'MCP journey',
  trigger: { kind: 'manual' },
  nodes: [{ id: 'echo', capability: 'system.echo' }],
  edges: [],
};

interface Stack {
  readonly directory: string;
  readonly driven: ReturnType<typeof composedDriven>;
  readonly mcp: McpEndpoint;
}

function buildStack(mcpToken?: string): Stack {
  const directory = mkdtempSync(join(tmpdir(), 'anvil-mcp-'));
  const roots = join(directory, 'extensions');
  mkdirSync(roots, { recursive: true });
  const driven = composedDriven(join(directory, 'anvil.db'));
  const mcp = new McpEndpoint({
    usecases: composedUsecases(driven),
    flowStore: driven.flowStore,
    capabilityRegistry: driven.capabilityRegistry,
    extensionFolder: driven.extensionFolder,
    extensionRoots: [roots],
    mcpToken,
  });
  return { directory, driven, mcp };
}

function dispose(stack: Stack): void {
  stack.driven.db.close();
  rmSync(stack.directory, { recursive: true, force: true });
}

let client: Client | undefined;

async function call(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const raw = await client?.callTool({ name, arguments: args });
  // The result schema parses at runtime: a drift in the wire shape fails here, loudly.
  const result = CallToolResultSchema.parse(raw);
  expect(result.isError ?? false).toBe(false);
  const blocks = result.content as ReadonlyArray<{ type: string; text?: string }>;
  const first = blocks[0];
  expect(first?.type).toBe('text');
  expect(typeof first?.text).toBe('string');
  return JSON.parse(first?.text ?? '') as Record<string, unknown>;
}

describe('McpEndpoint — in-process mount', () => {
  let stack: Stack;

  beforeEach(async () => {
    stack = buildStack();
    client = await stack.mcp.createInProcessSession('int-test-agent');
  });

  afterEach(async () => {
    await client?.close();
    client = undefined;
    dispose(stack);
  });

  it('lists the v1 surface with every schema converted', async () => {
    const listed = await client?.listTools();
    expect(listed?.tools.map((tool) => tool.name).sort()).toEqual(V1_TOOL_NAMES);
    for (const tool of listed?.tools ?? []) {
      expect(tool.inputSchema).toMatchObject({ type: 'object' });
      expect((tool.description ?? '').length).toBeGreaterThan(40);
    }
  });

  it('walks the log loop: emit under the mcp source, query, read the trace', async () => {
    const emitted = await call('events.emit', { type: 'system.ping', payload: {} });
    expect(emitted.status).toBe('recorded');
    const fact = emitted.fact as { id: string; seq: number; traceId: string; source: string };
    expect(fact.source).toBe('mcp');

    const queried = await call('log.query', { limit: 50 });
    const facts = queried.facts as Array<{ id: string }>;
    expect(facts.map((entry) => entry.id)).toContain(fact.id);

    const trace = await call('log.getTrace', { traceId: fact.traceId });
    const traceFacts = trace.facts as Array<{ id: string }>;
    expect(traceFacts.map((entry) => entry.id)).toContain(fact.id);
  });

  it('refuses an unknown fact type with the rejection fact attached', async () => {
    const refused = await call('events.emit', { type: 'no.such.type', payload: {} });
    expect(refused.status).toBe('rejected');
    expect(refused.reason).toBe('unknownType');
    const rejection = refused.rejection as { type: string };
    expect(rejection.type).toBe('log.typeRejected');
  });

  it('invokes a capability and refuses an unknown one', async () => {
    const invoked = await call('capabilities.invoke', {
      capabilityId: 'system.echo',
      input: { text: 'anvil' },
    });
    expect(invoked).toEqual({ status: 'invoked', output: { echoed: 'anvil' } });

    const unknown = await call('capabilities.invoke', { capabilityId: 'no.such', input: {} });
    expect(unknown).toEqual({ status: 'rejected', reason: 'unknownCapability' });
  });

  it('saves a flow proposed and cannot fire it before a human activates', async () => {
    const saved = await call('flows.save', { flow: DEMO_FLOW });
    expect(saved.status).toBe('saved');
    const revision = saved.revision as { revisionId: string; status: string; author: string };
    expect(revision.status).toBe('proposed');
    expect(revision.author).toBe('agent');

    const ran = await call('flows.run', { flowId: 'demo.mcp-flow' });
    expect(ran).toEqual({ status: 'rejected', reason: 'flowNotActive' });

    const listed = await call('flows.list', {});
    expect(listed.flows).toContainEqual(
      expect.objectContaining({ flowId: 'demo.mcp-flow', status: 'proposed' }),
    );
  });

  it('refuses an agent decision the class map has not freed', async () => {
    const decided = await call('approvals.decide', {
      approvalId: 'approval-that-need-not-exist',
      decision: 'approve',
    });
    expect(decided).toEqual({ status: 'refused', reason: 'agentDecisionNotPermitted' });
  });

  it('lists extensions, schedules and approvals over an empty installation', async () => {
    expect(await call('extensions.list', {})).toEqual({ extensions: [] });
    expect(await call('schedules.list', {})).toEqual({ schedules: [] });
    expect(await call('approvals.list', {})).toEqual({ approvals: [] });
  });
});

describe('McpEndpoint — http mount', () => {
  let stack: Stack;
  let listener: HttpListener;

  beforeEach(async () => {
    stack = buildStack();
    listener = new HttpListener({ port: 0 });
    stack.mcp.mount(listener);
    await listener.start(async () => ({ status: 404 }));
    client = new Client({ name: 'external-agent', version: '1.0.0' }, { capabilities: {} });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${listener.boundPort}/mcp`)),
    );
  });

  afterEach(async () => {
    await client?.close();
    client = undefined;
    await listener.stop();
    dispose(stack);
  });

  it('serves an external client the same v1 surface', async () => {
    const listed = await client?.listTools();
    expect(listed?.tools.map((tool) => tool.name).sort()).toEqual(V1_TOOL_NAMES);
  });

  it('shares the port with the fallback: one listener, two doors', async () => {
    const response = await fetch(`http://127.0.0.1:${listener.boundPort}/hooks/echo`, {
      method: 'POST',
      body: '{"text":"hi"}',
    });
    expect(response.status).toBe(404);
  });

  it('walks the agent journey over HTTP: emit, save proposed, cannot fire', async () => {
    const emitted = await call('events.emit', { type: 'system.ping', payload: {} });
    expect(emitted.status).toBe('recorded');

    const saved = await call('flows.save', { flow: DEMO_FLOW });
    expect(saved.status).toBe('saved');
    const revision = saved.revision as { status: string; author: string };
    expect(revision.status).toBe('proposed');
    expect(revision.author).toBe('agent');

    const ran = await call('flows.run', { flowId: 'demo.mcp-flow' });
    expect(ran).toEqual({ status: 'rejected', reason: 'flowNotActive' });

    const queried = await call('log.query', { limit: 20 });
    const facts = queried.facts as Array<{ source: string; type: string }>;
    expect(facts).toContainEqual(expect.objectContaining({ type: 'system.ping', source: 'mcp' }));
  });
});

describe('McpEndpoint — http mount behind a token', () => {
  let stack: Stack;
  let listener: HttpListener;

  beforeEach(async () => {
    stack = buildStack('s3cret');
    listener = new HttpListener({ port: 0 });
    stack.mcp.mount(listener);
    await listener.start(async () => ({ status: 404 }));
  });

  afterEach(async () => {
    await listener.stop();
    dispose(stack);
  });

  it('refuses a client that carries no bearer token', async () => {
    const anonymous = new Client({ name: 'no-token', version: '1.0.0' }, { capabilities: {} });
    await expect(
      anonymous.connect(
        new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${listener.boundPort}/mcp`)),
      ),
    ).rejects.toThrow();
  });

  it('serves a client that carries it', async () => {
    const authorized = new Client({ name: 'with-token', version: '1.0.0' }, { capabilities: {} });
    await authorized.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${listener.boundPort}/mcp`), {
        requestInit: { headers: { authorization: 'Bearer s3cret' } },
      }),
    );
    const listed = await authorized.listTools();
    expect(listed?.tools).toHaveLength(V1_TOOL_NAMES.length);
    await authorized.close();
  });
});
