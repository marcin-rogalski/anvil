import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { WebhookRequestDto } from '../dtos/WebhookRequestDto';
import type { WebhookResponseDto } from '../dtos/WebhookResponseDto';

// The socket half of the app's inbound HTTP: one localhost port. A mounted path is
// handed the raw socket — a streaming transport cannot ride a DTO — and everything
// else reaches the driving adapter as DTOs.
export class HttpListener {
  static readonly defaultPort = 43117;
  static readonly defaultMaxBodyBytes = 1_048_576;

  readonly #maxBodyBytes: number;
  readonly #mounts = new Map<
    string,
    (request: IncomingMessage, response: ServerResponse) => void | Promise<void>
  >();
  #port: number;
  #handle: ((request: WebhookRequestDto) => Promise<WebhookResponseDto>) | undefined;
  #server: Server | undefined;

  constructor(deps: { port?: number | undefined; maxBodyBytes?: number | undefined }) {
    this.#port = deps.port ?? HttpListener.defaultPort;
    this.#maxBodyBytes = deps.maxBodyBytes ?? HttpListener.defaultMaxBodyBytes;
  }

  /** Mounts one path ahead of the DTO fallback: the handler owns the response entirely,
   * errors and all. Mounted before or after start — the table is read per request. */
  mount(
    path: string,
    handler: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>,
  ): void {
    this.#mounts.set(path, handler);
  }

  async start(handle: (request: WebhookRequestDto) => Promise<WebhookResponseDto>): Promise<void> {
    if (this.#server !== undefined) {
      throw new Error('the listener is already started');
    }
    // Kept before the bind so a listener whose first bind failed can still moveTo a free port.
    this.#handle = handle;
    this.#server = await this.#bind(this.#port, handle);
  }

  /** Binds the new port with the same handler, and only then closes the old server: a
   * port that cannot be bound throws and leaves the old one serving untouched. */
  async moveTo(port: number): Promise<void> {
    const handle = this.#handle;
    if (handle === undefined) {
      throw new Error('the listener has not been started');
    }
    const previous = this.#server;
    if (previous !== undefined && port === this.boundPort) {
      return;
    }
    const next = await this.#bind(port, handle);
    this.#port = port;
    this.#server = next;
    if (previous !== undefined) {
      await this.#close(previous);
    }
  }

  async stop(): Promise<void> {
    const server = this.#server;
    if (server === undefined) {
      return;
    }
    this.#server = undefined;
    this.#handle = undefined;
    await this.#close(server);
  }

  get boundPort(): number {
    const address = this.#server?.address();
    if (address === null || address === undefined || typeof address === 'string') {
      throw new Error('the listener is not started');
    }
    return address.port;
  }

  async #bind(
    port: number,
    handle: (request: WebhookRequestDto) => Promise<WebhookResponseDto>,
  ): Promise<Server> {
    const server = createServer((request, response) => {
      void this.#serve(handle, request, response);
    });
    await new Promise<void>((resolve, reject) => {
      // The reject stays attached for the server's life: a later socket error lands on
      // an already-settled promise instead of crashing the process.
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => resolve());
    });
    return server;
  }

  #close(server: Server): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
      server.closeAllConnections();
    });
  }

  async #serve(
    handle: (request: WebhookRequestDto) => Promise<WebhookResponseDto>,
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const mounted = this.#mounts.get(url.pathname);
    if (mounted !== undefined) {
      try {
        await mounted(request, response);
      } catch {
        if (!response.headersSent) {
          response.writeHead(500);
          response.end();
        }
      }
      return;
    }
    let result: WebhookResponseDto;
    try {
      result = await handle(await this.#toRequest(request, url));
    } catch {
      result = { status: 500 };
    }
    const headers = result.body === undefined ? {} : { 'content-type': 'application/json' };
    try {
      response.writeHead(result.status, headers);
      response.end(result.body);
    } catch {
      // The client may already be gone; there is nothing left to tell it.
    }
  }

  async #toRequest(request: IncomingMessage, url: URL): Promise<WebhookRequestDto> {
    const body = await HttpListener.readBoundedBody(request, this.#maxBodyBytes);
    return {
      method: request.method ?? '',
      path: url.pathname,
      query: this.#queryOf(url),
      headers: this.#headersOf(request),
      body: body.text,
      bodyTooLarge: body.tooLarge,
    };
  }

  /** Reads a request body up to the byte bound: beyond it the rest is drained, never
   * buffered — the bound is memory, not attention. */
  static readBoundedBody(
    request: IncomingMessage,
    maxBytes: number,
  ): Promise<{ text: string | undefined; tooLarge: boolean }> {
    return new Promise((resolve) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let tooLarge = false;
      request.on('data', (chunk: Buffer) => {
        if (tooLarge) {
          return;
        }
        if (size + chunk.length > maxBytes) {
          tooLarge = true;
          chunks.length = 0;
          return;
        }
        size += chunk.length;
        chunks.push(chunk);
      });
      request.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ text: tooLarge || text === '' ? undefined : text, tooLarge });
      });
      request.on('error', () => resolve({ text: undefined, tooLarge }));
    });
  }

  #queryOf(url: URL): Record<string, string> {
    const query: Record<string, string> = {};
    for (const [key, value] of url.searchParams) {
      if (!(key in query)) {
        query[key] = value;
      }
    }
    return query;
  }

  #headersOf(request: IncomingMessage): Record<string, string> {
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(request.headers)) {
      if (value === undefined) {
        continue;
      }
      headers[key] = Array.isArray(value) ? (value[0] ?? '') : value;
    }
    return headers;
  }
}
