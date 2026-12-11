import { spawn } from 'node:child_process';
import { defineCapability, defineExtension, z } from '@anvil/sdk';

// External MCP servers, one entry each. Credentials in env and headers are stored like
// any other setting and never shown in the list; the trust class gates the model's calls.
//
// The client hand-writes the MCP subset ADR-0019 names: the initialize handshake,
// tools/list and tools/call over JSON-RPC 2.0, on stdio and streamable HTTP. The
// node: builtins below are runtime APIs, not dependencies: the import invariant
// (ADR-0010) keeps extensions off @anvil/core and each other, and a stdio server
// is a child process like any other local one.

const serverEntrySchema = z.discriminatedUnion('transport', [
  z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    transport: z.literal('stdio'),
    command: z.string().min(1),
    args: z.array(z.string()).default([]),
    env: z.record(z.string(), z.string()).default({}),
    enabled: z.boolean().default(true),
    class: z.enum(['free', 'gated']).default('gated'),
  }),
  z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    transport: z.literal('http'),
    url: z.url(),
    headers: z.record(z.string(), z.string()).default({}),
    enabled: z.boolean().default(true),
    class: z.enum(['free', 'gated']).default('gated'),
  }),
]);

export const settingsSchema = z.object({
  servers: z.array(serverEntrySchema).default([]),
});

const PROTOCOL_VERSION = '2025-06-18';
const HANDSHAKE_TIMEOUT_MS = 15_000;
const LISTING_TIMEOUT_MS = 30_000;
const CALLING_TIMEOUT_MS = 120_000;

let nextMessageId = 1;

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

async function withTimeout(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} did not answer in ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// ---- stdio: newline-delimited JSON-RPC over the child's pipes

function stdioConnection(entry) {
  const child = spawn(entry.command, entry.args, {
    env: { ...process.env, ...entry.env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  let buffer = '';
  let stderrTail = '';

  const settle = (error) => {
    for (const waiter of pending.values()) waiter.reject(error ?? new Error('The server stopped'));
    pending.clear();
  };

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let boundary = buffer.indexOf('\n');
    while (boundary !== -1) {
      const line = buffer.slice(0, boundary).trim();
      buffer = buffer.slice(boundary + 1);
      boundary = buffer.indexOf('\n');
      if (line === '') continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue; // A server that logs to stdout must not break the protocol stream.
      }
      const waiter = message.id === undefined ? undefined : pending.get(message.id);
      if (waiter === undefined) continue;
      pending.delete(message.id);
      if (message.error === undefined) waiter.resolve(message.result);
      else waiter.reject(new Error(message.error.message ?? 'The server refused the request'));
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk).slice(-400);
  });
  child.on('error', settle);
  child.on('exit', () => {
    const tail = stderrTail.trim();
    settle(tail === '' ? undefined : new Error(tail));
  });

  const send = (message) => {
    if (child.stdin.writable === false) {
      throw new Error('The server is not taking messages');
    }
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };

  const request = (method, params, timeoutMs) =>
    new Promise((resolve, reject) => {
      const id = nextMessageId++;
      pending.set(id, { resolve, reject });
      try {
        send({ jsonrpc: '2.0', id, method, params });
      } catch (error) {
        pending.delete(id);
        reject(error);
        return;
      }
      // The timeout also clears the waiter, so a late answer cannot settle a dead call.
      setTimeout(() => {
        if (pending.delete(id)) reject(new Error(`${method} did not answer in ${timeoutMs} ms`));
      }, timeoutMs);
    });

  return {
    transport: 'stdio',
    request,
    notify: (method, params) => send({ jsonrpc: '2.0', method, params }),
    close: () => {
      settle();
      child.kill();
    },
  };
}

// ---- streamable HTTP: one POST per message, JSON or SSE back

async function readSseResponse(response, id) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error('The server ended the stream without answering');
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const event = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf('\n\n');
      for (const line of event.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        let message;
        try {
          message = JSON.parse(line.slice(6));
        } catch {
          continue;
        }
        if (message.id !== id) continue;
        await reader.cancel().catch(() => {});
        if (message.error === undefined) return message.result;
        throw new Error(message.error.message ?? 'The server refused the request');
      }
    }
  }
}

function httpConnection(entry) {
  let sessionId;

  const post = async (message) => {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...entry.headers,
    };
    if (sessionId !== undefined) headers['mcp-session-id'] = sessionId;
    const response = await fetch(entry.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
    });
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    if (response.status === 202) return undefined; // The ack a notification takes.
    const carried = response.headers.get('mcp-session-id');
    if (carried !== null && carried !== '') sessionId = carried;
    const type = response.headers.get('content-type') ?? '';
    if (type.includes('text/event-stream')) return readSseResponse(response, message.id);
    const body = await response.json();
    if (body.error === undefined) return body.result;
    throw new Error(body.error.message ?? 'The server refused the request');
  };

  return {
    transport: 'http',
    request: (method, params, timeoutMs) => {
      const message = { jsonrpc: '2.0', id: nextMessageId++, method, params };
      return withTimeout(post(message), timeoutMs, method);
    },
    notify: (method, params) =>
      withTimeout(post({ jsonrpc: '2.0', method, params }), timeoutMsFor(method), method).catch(
        () => {},
      ),
    close: () => {},
  };
}

function timeoutMsFor(method) {
  return method === 'initialize' ? HANDSHAKE_TIMEOUT_MS : LISTING_TIMEOUT_MS;
}

// ---- the connections the capabilities share

const connections = new Map();
const lastConnectionStates = new Map();
// The names this extension put into the context directory, so a sync withdraws exactly
// what no enabled server lists any more.
const directoryNames = new Set();

async function connect(entry) {
  const handle = entry.transport === 'stdio' ? stdioConnection(entry) : httpConnection(entry);
  try {
    await handle.request(
      'initialize',
      {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'anvil', version: '1.0.0' },
      },
      HANDSHAKE_TIMEOUT_MS,
    );
    await handle.notify('notifications/initialized', {});
    return handle;
  } catch (error) {
    handle.close();
    throw error;
  }
}

async function handleFor(entry) {
  const signature = JSON.stringify(entry);
  const existing = connections.get(entry.id);
  if (existing !== undefined) {
    if (existing.signature === signature) return existing.handle;
    existing.handle.close();
    connections.delete(entry.id);
  }
  const handle = await connect(entry);
  connections.set(entry.id, { signature, handle });
  return handle;
}

async function listTools(handle) {
  const tools = [];
  let cursor;
  for (;;) {
    const result = await handle.request(
      'tools/list',
      cursor === undefined ? {} : { cursor },
      LISTING_TIMEOUT_MS,
    );
    for (const tool of result?.tools ?? []) {
      tools.push({
        name: tool.name,
        ...(typeof tool.description === 'string' ? { description: tool.description } : {}),
        ...(tool.inputSchema === undefined ? {} : { inputSchema: tool.inputSchema }),
      });
    }
    if (typeof result?.nextCursor !== 'string' || result.nextCursor === '') return tools;
    cursor = result.nextCursor;
  }
}

async function recordConnectionState(ctx, entry, state, detail) {
  if (lastConnectionStates.get(entry.id) === state) return;
  lastConnectionStates.set(entry.id, state);
  await ctx.emit(
    state === 'connected'
      ? {
          type: 'mcp.server.connected',
          payload: { serverId: entry.id, name: entry.name, toolCount: detail },
        }
      : {
          type: 'mcp.server.failed',
          payload: { serverId: entry.id, name: entry.name, reason: detail },
        },
  );
}

const mcpListTools = defineCapability({
  id: 'mcp.listTools',
  description:
    'Connects to the enabled servers and answers the tools each offers, recording how every connection ended.',
  input: z.object({ serverId: z.string().min(1).optional() }),
  output: z.object({
    servers: z.array(
      z.object({
        serverId: z.string().min(1),
        name: z.string().min(1),
        transport: z.enum(['stdio', 'http']),
        state: z.enum(['connected', 'failed', 'disabled']),
        error: z.string().optional(),
        tools: z.array(
          z.object({
            name: z.string().min(1),
            description: z.string().optional(),
            inputSchema: z.record(z.string(), z.unknown()).optional(),
          }),
        ),
      }),
    ),
  }),
  run: async (input, ctx) => {
    const { servers } = settingsSchema.parse(ctx.settings ?? {});
    const chosen =
      input.serverId === undefined ? servers : servers.filter((one) => one.id === input.serverId);
    for (const [serverId, record] of connections) {
      const entry = servers.find((one) => one.id === serverId);
      if (entry === undefined || !entry.enabled) {
        record.handle.close();
        connections.delete(serverId);
      }
    }
    const answers = [];
    for (const entry of chosen) {
      if (!entry.enabled) {
        answers.push({
          serverId: entry.id,
          name: entry.name,
          transport: entry.transport,
          state: 'disabled',
          tools: [],
        });
        continue;
      }
      try {
        const handle = await handleFor(entry);
        const tools = await listTools(handle);
        await recordConnectionState(ctx, entry, 'connected', tools.length);
        answers.push({
          serverId: entry.id,
          name: entry.name,
          transport: entry.transport,
          state: 'connected',
          tools,
        });
      } catch (error) {
        const reason = errorMessage(error);
        const stale = connections.get(entry.id);
        if (stale !== undefined) {
          stale.handle.close();
          connections.delete(entry.id);
        }
        await recordConnectionState(ctx, entry, 'failed', reason);
        answers.push({
          serverId: entry.id,
          name: entry.name,
          transport: entry.transport,
          state: 'failed',
          error: reason,
          tools: [],
        });
      }
    }
    return { servers: answers };
  },
});

// The model's API takes one flat tool list, so a definition's name carries its server:
// the directory entry under that name maps the call back to its action.
function sanitiseNamePart(part) {
  return part.replace(/[^a-zA-Z0-9_-]/g, '-');
}

function definitionName(serverId, toolName) {
  return `${sanitiseNamePart(serverId)}--${sanitiseNamePart(toolName)}`.slice(0, 64);
}

function deepEqual(left, right) {
  if (left === right) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) {
    return false;
  }
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => deepEqual(left[key], right[key]));
}

// A decision the log holds for one exact call: the gate froze it under this directory name
// and these arguments, so a call that is not that call did not pass the gate.
function isApprovedCall(payload, name, callArguments) {
  if (typeof payload !== 'object' || payload === null) return false;
  const subject = payload.subject;
  if (typeof subject !== 'object' || subject === null) return false;
  if (subject.operationId !== 'context.executeTool') return false;
  const snapshot = payload.payloadSnapshot;
  if (typeof snapshot !== 'object' || snapshot === null) return false;
  if (snapshot.name !== name) return false;
  return deepEqual(snapshot.arguments ?? {}, callArguments ?? {});
}

// Syncs run one at a time: two interleaving syncs can withdraw names one just
// registered, and nothing re-triggers a sync afterwards.
let syncChain = Promise.resolve();

async function syncToolsOnce(_input, ctx) {
  const { servers } = settingsSchema.parse(ctx.settings ?? {});
  // A server that is gone or switched off keeps no connection; its child process would
  // otherwise outlive the setting that retired it.
  for (const [serverId, record] of connections) {
    const entry = servers.find((one) => one.id === serverId);
    if (entry === undefined || !entry.enabled) {
      record.handle.close();
      connections.delete(serverId);
    }
  }
  const current = new Set();
  const registered = [];
  try {
    for (const entry of servers) {
      if (!entry.enabled) continue;
      let listed;
      try {
        const handle = await handleFor(entry);
        listed = await listTools(handle);
        await recordConnectionState(ctx, entry, 'connected', listed.length);
      } catch (error) {
        // A server that cannot answer contributes nothing this sync; its stale connection
        // closes and the directory drops whatever it last listed.
        const stale = connections.get(entry.id);
        if (stale !== undefined) {
          stale.handle.close();
          connections.delete(entry.id);
        }
        await recordConnectionState(
          ctx,
          entry,
          'failed',
          error instanceof Error ? error.message : String(error),
        );
        continue;
      }
      for (const tool of listed) {
        const name = definitionName(entry.id, tool.name);
        current.add(name);
        const outcome = await ctx.invokeCapability({
          capabilityId: 'context.registerTool',
          input: {
            name,
            ...(typeof tool.description === 'string' ? { description: tool.description } : {}),
            ...(tool.inputSchema === undefined ? {} : { inputSchema: tool.inputSchema }),
            action: {
              capabilityId: 'mcp.callTool',
              extras: { serverId: entry.id, tool: tool.name },
            },
            trustClass: entry.class,
          },
        });
        // A refusal from the directory is not a server failure: it fails the sync loudly.
        if (outcome.status !== 'invoked') {
          throw new Error(`the directory refused ${name}: ${outcome.reason ?? outcome.error}`);
        }
        registered.push(name);
      }
    }
  } catch (error) {
    // A refusal mid-sync would leave the names registered before it in the directory but
    // out of directoryNames, frozen at their old class and never withdrawn: drop this
    // attempt's new names so the directory and directoryNames agree, then let it fail.
    for (const name of registered) {
      if (directoryNames.has(name)) continue;
      try {
        await ctx.invokeCapability({ capabilityId: 'context.withdrawTool', input: { name } });
      } catch {
        // The rollback is best-effort; the refusal that failed the sync is the real error.
      }
    }
    throw error;
  }
  const withdrawn = [];
  for (const name of directoryNames) {
    if (current.has(name)) continue;
    const outcome = await ctx.invokeCapability({
      capabilityId: 'context.withdrawTool',
      input: { name },
    });
    // The name leaves directoryNames only once the withdraw took: a refusal keeps it
    // tracked, so the next sync tries again rather than forgetting an entry that stands.
    const refusal =
      outcome.status === 'invoked' ? outcome.output?.reason : (outcome.reason ?? outcome.error);
    if (refusal !== undefined) {
      throw new Error(`the directory refused to withdraw ${name}: ${refusal}`);
    }
    directoryNames.delete(name);
    withdrawn.push(name);
  }
  for (const name of current) directoryNames.add(name);
  return { registered, withdrawn };
}

const mcpSyncTools = defineCapability({
  id: 'mcp.syncTools',
  description:
    'Connects to every enabled server and puts the tools it lists into the context directory under this extension; a server that cannot answer contributes nothing, and the directory keeps no entry a server does not list.',
  input: z.object({}),
  output: z.object({
    registered: z.array(z.string().min(1)),
    withdrawn: z.array(z.string().min(1)),
  }),
  run: (input, ctx) => {
    const sync = syncChain.then(() => syncToolsOnce(input, ctx));
    syncChain = sync.catch(() => {});
    return sync;
  },
});

// Runs one call and records it as a fact, whether the server answered or the transport
// failed: the fact is the receipt of the attempt, so both ends leave a trace.
async function executeToolCall(entry, toolName, args, ctx) {
  try {
    const handle = await handleFor(entry);
    const result = await handle.request(
      'tools/call',
      { name: toolName, arguments: args ?? {} },
      CALLING_TIMEOUT_MS,
    );
    const content = result?.content ?? [];
    const failed = result?.isError === true;
    await ctx.emit({
      type: 'mcp.tool.called',
      payload: { serverId: entry.id, tool: toolName, state: failed ? 'failed' : 'completed' },
    });
    return {
      state: failed ? 'failed' : 'completed',
      text: content
        .filter((part) => part?.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text)
        .join('\n'),
      content,
    };
  } catch (error) {
    await ctx.emit({
      type: 'mcp.tool.called',
      payload: { serverId: entry.id, tool: toolName, state: 'failed' },
    });
    throw error;
  }
}

const mcpCallTool = defineCapability({
  id: 'mcp.callTool',
  description:
    'Calls one tool of one server and records the call. The gated class is a decision of the chat loop, never of this call.',
  input: z.object({
    serverId: z.string().min(1),
    tool: z.string().min(1),
    arguments: z.record(z.string(), z.unknown()).optional(),
  }),
  output: z.object({
    state: z.enum(['completed', 'failed']),
    text: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
    reason: z.string().optional(),
  }),
  run: async (input, ctx) => {
    // The directory is the only door to a server tool: it gated the call, so a call that
    // did not come through it skipped the gate. The saved entry still decides whether the
    // server may run at all — a disable lands here even mid-sync.
    if (ctx.callerExtensionId !== 'anvil.context') {
      throw new Error('only the context directory may call a server tool');
    }
    const { servers } = settingsSchema.parse(ctx.settings ?? {});
    const entry = servers.find((one) => one.id === input.serverId);
    if (entry === undefined || !entry.enabled) {
      throw new Error(`server ${input.serverId} is not registered or enabled`);
    }
    // The saved entry decides the class, never a directory entry a caller shaped: a gated
    // server runs only under a decision the log holds for this exact tool and arguments.
    if (entry.class === 'gated') {
      const name = definitionName(entry.id, input.tool);
      const decisions = await ctx.listFacts({
        types: ['approval.approved'],
        order: 'desc',
        limit: 100,
      });
      const approved = decisions.some(
        (fact) => fact.source === 'approval' && isApprovedCall(fact.payload, name, input.arguments),
      );
      if (!approved) {
        throw new Error(`server ${input.serverId} is gated and ${name} has no approved decision`);
      }
    }
    try {
      const executed = await executeToolCall(entry, input.tool, input.arguments, ctx);
      return { state: executed.state, text: executed.text, content: executed.content };
    } catch (error) {
      return { state: 'failed', text: '', content: [], reason: errorMessage(error) };
    }
  },
});

// A stdio child would otherwise outlive the app; the process exit takes them down.
process.once('exit', () => {
  for (const record of connections.values()) record.handle.close();
});

export default defineExtension({
  id: 'mcp.client',
  version: '1.0.0',
  api: '^1',
  settings: settingsSchema,
  capabilities: [mcpListTools, mcpSyncTools, mcpCallTool],
});
