import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { composedUsecases } from '../../composedUsecases';
import type { CapabilityRegistryPort } from '../../application/ports/adapters/CapabilityRegistryPort';
import type { ExtensionFolderPort } from '../../application/ports/adapters/ExtensionFolderPort';
import type { FlowStorePort } from '../../application/ports/adapters/FlowStorePort';
import type { ApprovalOrigin } from '../../domain/ApprovalRequest';
import { HttpListener } from '../driven/HttpListener';
import { buildMcpTools, type McpToolContext } from './McpToolCatalog';

type Usecases = ReturnType<typeof composedUsecases>;

export interface McpEndpointDeps {
  readonly usecases: Usecases;
  readonly flowStore: FlowStorePort;
  readonly capabilityRegistry: CapabilityRegistryPort;
  readonly extensionFolder: ExtensionFolderPort;
  readonly extensionRoots: readonly string[];
  /** When set, /mcp demands this bearer token; the documented loopback default is none. */
  readonly mcpToken?: string | undefined;
}

/** The MCP driving adapter: one tool registry over the usecases the IPC endpoint rides
 * (ADR-0007), with the caller's origin stamped into every fact and proposal it provokes. */
export class McpEndpoint {
  static readonly serverName = 'anvil';
  static readonly serverVersion = '0.0.0';
  static readonly routePath = '/mcp';
  static readonly defaultMaxBodyBytes = 1_048_576;

  readonly #deps: McpEndpointDeps;
  readonly #sessions = new Map<string, StreamableHTTPServerTransport>();

  constructor(deps: McpEndpointDeps) {
    this.#deps = deps;
  }

  /** The HTTP mount: /mcp on the shared listener — one port for webhooks and MCP — with
   * the transport owning the socket, so streaming and session semantics stay the SDK's. */
  mount(listener: HttpListener): void {
    listener.mount(McpEndpoint.routePath, (request, response) =>
      this.#handleHttp(request, response),
    );
  }

  /** The in-process mount: a linked transport pair, the server side carrying the agent
   * origin, so the app's own models call the same tools without a network. */
  async createInProcessSession(agentId: string): Promise<Client> {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = this.#createServer({ kind: 'agent', agentId });
    await server.connect(serverTransport);
    const client = new Client(
      { name: McpEndpoint.serverName, version: McpEndpoint.serverVersion },
      { capabilities: {} },
    );
    await client.connect(clientTransport);
    return client;
  }

  async stop(): Promise<void> {
    const transports = [...this.#sessions.values()];
    this.#sessions.clear();
    for (const transport of transports) {
      await transport.close();
    }
  }

  #createServer(origin: ApprovalOrigin): McpServer {
    const server = new McpServer({
      name: McpEndpoint.serverName,
      version: McpEndpoint.serverVersion,
    });
    const context: McpToolContext = {
      origin,
      usecases: this.#deps.usecases,
      flowStore: this.#deps.flowStore,
      capabilityRegistry: this.#deps.capabilityRegistry,
      extensionFolder: this.#deps.extensionFolder,
      extensionRoots: this.#deps.extensionRoots,
    };
    for (const definition of buildMcpTools()) {
      server.registerTool(
        definition.name,
        { description: definition.description, inputSchema: definition.inputSchema },
        async (args: unknown) => {
          const result = await definition.execute(args, context);
          return { content: [{ type: 'text', text: JSON.stringify(result) }] };
        },
      );
    }
    return server;
  }

  async #handleHttp(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!this.#authorized(request)) {
      this.#writeError(response, 401, -32000, 'unauthorized');
      return;
    }
    const sessionId = this.#sessionIdOf(request);
    if (request.method === 'POST') {
      await this.#handlePost(request, response, sessionId);
      return;
    }
    if (request.method === 'GET' || request.method === 'DELETE') {
      if (sessionId === undefined) {
        this.#writeError(response, 400, -32000, 'Missing session ID');
        return;
      }
      const transport = this.#sessions.get(sessionId);
      if (transport === undefined) {
        this.#writeError(response, 404, -32001, 'Session not found');
        return;
      }
      await transport.handleRequest(request, response);
      return;
    }
    this.#writeError(response, 405, -32000, 'Method not allowed');
  }

  async #handlePost(
    request: IncomingMessage,
    response: ServerResponse,
    sessionId: string | undefined,
  ): Promise<void> {
    const body = await HttpListener.readBoundedBody(request, McpEndpoint.defaultMaxBodyBytes);
    if (body.tooLarge) {
      this.#writeError(response, 413, -32000, 'Payload too large');
      return;
    }
    const parsed = body.text === undefined ? undefined : this.#parseJson(body.text);
    if (sessionId !== undefined) {
      const transport = this.#sessions.get(sessionId);
      if (transport === undefined) {
        this.#writeError(response, 404, -32001, 'Session not found');
        return;
      }
      await transport.handleRequest(request, response, parsed);
      return;
    }
    if (parsed === undefined || !isInitializeRequest(parsed)) {
      this.#writeError(response, 400, -32000, 'Bad Request: No valid session ID provided');
      return;
    }
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      // Stored from the SDK's own callback: a follow-up request can arrive before
      // handleRequest resolves, and it must find the session waiting.
      onsessioninitialized: (initializedId) => {
        this.#sessions.set(initializedId, transport);
      },
    });
    transport.onclose = () => {
      const closedId = transport.sessionId;
      if (closedId !== undefined) {
        this.#sessions.delete(closedId);
      }
    };
    const origin: ApprovalOrigin = { kind: 'agent', agentId: parsed.params.clientInfo.name };
    await this.#createServer(origin).connect(transport);
    await transport.handleRequest(request, response, parsed);
  }

  #authorized(request: IncomingMessage): boolean {
    const token = this.#deps.mcpToken;
    if (token === undefined) {
      return true;
    }
    return request.headers.authorization === `Bearer ${token}`;
  }

  #sessionIdOf(request: IncomingMessage): string | undefined {
    const header = request.headers['mcp-session-id'];
    if (header === undefined) {
      return undefined;
    }
    return Array.isArray(header) ? header[0] : header;
  }

  #parseJson(text: string): unknown {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return undefined;
    }
  }

  #writeError(response: ServerResponse, status: number, code: number, message: string): void {
    this.#writeJson(response, status, { jsonrpc: '2.0', error: { code, message }, id: null });
  }

  #writeJson(response: ServerResponse, status: number, payload: unknown): void {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(payload));
  }
}
