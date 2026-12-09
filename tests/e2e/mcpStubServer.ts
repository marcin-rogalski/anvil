import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';

export interface McpCall {
  readonly name: string;
  readonly args: Record<string, unknown>;
}

export interface McpStub {
  readonly url: string;
  readonly calls: McpCall[];
  close(): Promise<void>;
}

// JSON-RPC 2.0 over streamable HTTP, the subset the client speaks: initialize,
// tools/list and tools/call. One tool, add, answering the sum of two numbers; every
// call is recorded so a journey can tell what the server heard. Loopback only: the
// tests never reach the network or a third party.
export async function startMcpStub(): Promise<McpStub> {
  const calls: McpCall[] = [];
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer | string) => {
      raw += chunk;
    });
    req.on('end', () => {
      const message = JSON.parse(raw) as {
        id?: number;
        method?: string;
        params?: { name?: string; arguments?: Record<string, unknown> };
      };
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
      } else if (message.method === 'tools/call') {
        calls.push({ name: message.params?.name ?? '', args: message.params?.arguments ?? {} });
        const total =
          Number(message.params?.arguments?.a ?? 0) + Number(message.params?.arguments?.b ?? 0);
        result = { content: [{ type: 'text', text: String(total) }] };
      } else {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the stub did not bind a port');
  }
  return {
    url: `http://127.0.0.1:${address.port}/mcp`,
    calls,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
