import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { WebhookRequestDto } from '../dtos/WebhookRequestDto';
import type { WebhookResponseDto } from '../dtos/WebhookResponseDto';

// The socket half of the webhook surface: one localhost port, requests handed to the
// driving adapter as DTOs. The body bound stops buffering at the cap, so an oversized
// body is refused without ever being held whole.
export class HttpListener {
  static readonly defaultPort = 43117;
  static readonly defaultMaxBodyBytes = 1_048_576;

  readonly #port: number;
  readonly #maxBodyBytes: number;
  #server: Server | undefined;

  constructor(deps: { port?: number | undefined; maxBodyBytes?: number | undefined }) {
    this.#port = deps.port ?? HttpListener.defaultPort;
    this.#maxBodyBytes = deps.maxBodyBytes ?? HttpListener.defaultMaxBodyBytes;
  }

  async start(handle: (request: WebhookRequestDto) => Promise<WebhookResponseDto>): Promise<void> {
    if (this.#server !== undefined) {
      throw new Error('the listener is already started');
    }
    const server = createServer((request, response) => {
      void this.#serve(handle, request, response);
    });
    await new Promise<void>((resolve, reject) => {
      // The reject stays attached for the server's life: a later socket error lands on
      // an already-settled promise instead of crashing the process.
      server.once('error', reject);
      server.listen(this.#port, '127.0.0.1', () => resolve());
    });
    this.#server = server;
  }

  async stop(): Promise<void> {
    const server = this.#server;
    if (server === undefined) {
      return;
    }
    this.#server = undefined;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
      server.closeAllConnections();
    });
  }

  get boundPort(): number {
    const address = this.#server?.address();
    if (address === null || address === undefined || typeof address === 'string') {
      throw new Error('the listener is not started');
    }
    return address.port;
  }

  async #serve(
    handle: (request: WebhookRequestDto) => Promise<WebhookResponseDto>,
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    let result: WebhookResponseDto;
    try {
      result = await handle(await this.#toRequest(request));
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

  async #toRequest(request: IncomingMessage): Promise<WebhookRequestDto> {
    const body = await this.#readBody(request);
    const url = new URL(request.url ?? '/', 'http://localhost');
    return {
      method: request.method ?? '',
      path: url.pathname,
      query: this.#queryOf(url),
      headers: this.#headersOf(request),
      body: body.text,
      bodyTooLarge: body.tooLarge,
    };
  }

  #readBody(request: IncomingMessage): Promise<{ text: string | undefined; tooLarge: boolean }> {
    return new Promise((resolve) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let tooLarge = false;
      request.on('data', (chunk: Buffer) => {
        if (tooLarge) {
          // Drain without buffering: the bound is memory, not attention.
          return;
        }
        if (size + chunk.length > this.#maxBodyBytes) {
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
