import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { composedUsecases } from '../../composedUsecases';
import type { CapabilityRegistryPort } from '../../application/ports/adapters/CapabilityRegistryPort';
import type { ExtensionFolderPort } from '../../application/ports/adapters/ExtensionFolderPort';
import type { FlowStorePort } from '../../application/ports/adapters/FlowStorePort';
import type { ApprovalOrigin } from '../../domain/ApprovalRequest';
import { buildMcpTools, type McpToolContext } from './McpToolCatalog';

type Usecases = ReturnType<typeof composedUsecases>;

export interface McpEndpointDeps {
  readonly usecases: Usecases;
  readonly flowStore: FlowStorePort;
  readonly capabilityRegistry: CapabilityRegistryPort;
  readonly extensionFolder: ExtensionFolderPort;
  readonly extensionRoots: readonly string[];
}

/** The MCP driving adapter: one tool registry over the usecases the IPC endpoint rides
 * (ADR-0007), with the caller's origin stamped into every fact and proposal it provokes. */
export class McpEndpoint {
  static readonly serverName = 'anvil';
  static readonly serverVersion = '0.0.0';

  readonly #deps: McpEndpointDeps;

  constructor(deps: McpEndpointDeps) {
    this.#deps = deps;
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
}
