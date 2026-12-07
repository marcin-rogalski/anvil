import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from '@playwright/test';
import type { ElectronApplication } from '@playwright/test';

export const repoExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface StubChatRequest {
  readonly model: string;
  readonly messages: readonly { readonly role: string; readonly content: string }[];
}

export interface StubOmlx {
  readonly baseUrl: string;
  readonly chatRequests: StubChatRequest[];
  close(): Promise<void>;
}

// The models oMLX would serve: the profile builder reads id, model_type and max_model_len.
const STUB_MODELS = [
  {
    id: 'stub-full',
    object: 'model',
    created: 1730000000,
    owned_by: 'omlx',
    model_type: 'chat',
    max_model_len: 8192,
  },
  {
    id: 'stub-lean',
    object: 'model',
    created: 1730000000,
    owned_by: 'omlx',
    model_type: 'chat',
    max_model_len: 4096,
  },
];

// Stands in for the oMLX server: the journeys never reach a third party, so the stub
// speaks the same two endpoints and streams the reply at a pace the test can observe.
export async function startStubOmlx(
  options: { readonly chunkDelayMs?: number; readonly chunks?: readonly string[] } = {},
): Promise<StubOmlx> {
  const chunks = options.chunks ?? ['ALPHA ', 'BETA omega', ' gamma'];
  const delay = options.chunkDelayMs ?? 250;
  const chatRequests: StubChatRequest[] = [];
  const server = createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/v1/models') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ object: 'list', data: STUB_MODELS }));
      return;
    }
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      let body = '';
      request.on('data', (part) => {
        body += part;
      });
      request.on('end', () => {
        const parsed = JSON.parse(body) as {
          model?: string;
          messages?: StubChatRequest['messages'];
        };
        chatRequests.push({ model: parsed.model ?? '', messages: parsed.messages ?? [] });
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        void (async () => {
          for (const chunk of chunks) {
            await sleep(delay);
            if (response.destroyed) return;
            response.write(
              `data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`,
            );
          }
          if (response.destroyed) return;
          response.write('data: [DONE]\n\n');
          response.end();
        })();
      });
      return;
    }
    response.writeHead(404);
    response.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the oMLX stub did not bind a port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    chatRequests,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the probe did not bind a port');
  }
  const { port } = address;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

// A null webhookPort leaves the port to the stored preference: the variable is dropped
// from the inherited environment too, or an outer ANVIL_WEBHOOK_PORT would pin it.
export const launchAnvil = async (
  home: string,
  webhookPort: string | null,
  firstParty?: string,
): Promise<ElectronApplication> => {
  const env: Record<string, string | undefined> = {
    ...process.env,
    ANVIL_DB_PATH: join(home, 'anvil.db'),
    ANVIL_FIRST_PARTY_EXTENSIONS: firstParty ?? repoExtensions,
    ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
  };
  if (webhookPort === null) {
    delete env.ANVIL_WEBHOOK_PORT;
  } else {
    env.ANVIL_WEBHOOK_PORT = webhookPort;
  }
  return electron.launch({ args: ['.'], env: env as Record<string, string> });
};

export const makeHome = (): string => mkdtempSync(join(tmpdir(), 'anvil-chat-'));

export const disposeHome = (home: string): void => rmSync(home, { recursive: true, force: true });

// The shipped oMLX default points at a real server on this machine; the journeys point
// the extension at the stub instead, straight into the store the app reads at invoke.
export function seedOmlxSettings(dbPath: string, baseUrl: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 10000;');
    db.prepare('INSERT OR REPLACE INTO settings (extension_id, content) VALUES (?, ?)').run(
      'omlx.provider',
      JSON.stringify({ baseUrl }),
    );
  } finally {
    db.close();
  }
}

export interface FactRow {
  readonly seq: number;
  readonly type: string;
  readonly source: string;
  readonly traceId: string;
  readonly payload: unknown;
}

export function queryFacts(dbPath: string): FactRow[] {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 10000;');
    const rows = db
      .prepare('SELECT seq, type, source, trace_id, payload FROM facts ORDER BY seq;')
      .all() as { seq: number; type: string; source: string; trace_id: string; payload: string }[];
    return rows.map((row) => ({
      seq: row.seq,
      type: row.type,
      source: row.source,
      traceId: row.trace_id,
      payload: JSON.parse(row.payload) as unknown,
    }));
  } finally {
    db.close();
  }
}

export function factField(payload: unknown, name: string): unknown {
  return typeof payload === 'object' && payload !== null
    ? (payload as Record<string, unknown>)[name]
    : undefined;
}

// One turn is one trace: the prompt's trace is the run's trace, so the last prompt
// naming this text carries the whole turn.
export function turnTraceOf(dbPath: string, promptText: string): string {
  const prompts = queryFacts(dbPath).filter(
    (fact) => fact.type === 'chat.prompt' && factField(fact.payload, 'text') === promptText,
  );
  const last = prompts.at(-1);
  if (last === undefined) {
    throw new Error(`no chat.prompt named "${promptText}" in the log`);
  }
  return last.traceId;
}
