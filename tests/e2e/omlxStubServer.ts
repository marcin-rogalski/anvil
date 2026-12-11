import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';

export interface OmlxStub {
  readonly baseUrl: string;
  // Every completion request the provider sent, in order: a journey asserts on the tools
  // the plan carried and the tool result the turn fed back.
  readonly chatRequests: { stream: boolean; body: Record<string, unknown> }[];
  // Every /v1/web/search query the stack received, in order.
  readonly webSearches: { query: string }[];
  close(): Promise<void>;
}

interface OmlxStubToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: Record<string, unknown>;
}

export interface OmlxStubOptions {
  // The calls the first completion answers with; later completions echo as before, so
  // the journey reads like a turn whose model stopped calling once the results landed.
  readonly toolCalls?: readonly OmlxStubToolCall[];
  // The reasoning streamed as reasoning_content deltas before the reply's words, so a
  // journey reads a turn whose model thought out loud.
  readonly thinking?: string;
  // The results /v1/web/search answers with, in the shape the stack carries them.
  readonly webSearchResults?: readonly { title: string; url: string; snippet: string }[];
}

const WORD_PAUSE_MS = 40;

// The picker's list: stub-chat keeps the journeys at the window the context extension
// assumes by default, stub-tiny gives a journey a window of its own to pick.
const STUB_MODELS = [
  {
    id: 'stub-chat',
    object: 'model',
    created: 0,
    owned_by: 'omlx',
    model_type: 'llm',
    max_model_len: 8192,
  },
  {
    id: 'stub-tiny',
    object: 'model',
    created: 0,
    owned_by: 'omlx',
    model_type: 'llm',
    max_model_len: 4096,
  },
];

// The oMLX shape the provider reads: server-sent events of deltas, [DONE] at the end.
// The reply echoes the last user message word by word, as the old stub provider did, so
// the journeys keep their expectations without a model. Tests never reach a third party.
export async function startOmlxStub(options: OmlxStubOptions = {}): Promise<OmlxStub> {
  let completions = 0;
  const chatRequests: { stream: boolean; body: Record<string, unknown> }[] = [];
  const webSearches: { query: string }[] = [];
  const server: Server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: STUB_MODELS }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1/web/search') {
      let body = '';
      req.on('data', (chunk: Buffer | string) => {
        body += chunk;
      });
      req.on('end', () => {
        const parsed = JSON.parse(body) as { query?: string };
        webSearches.push({ query: parsed.query ?? '' });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            provider: 'stub',
            results: options.webSearchResults ?? [],
          }),
        );
      });
      return;
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    req.on('data', (chunk: Buffer | string) => {
      body += chunk;
    });
    req.on('end', () => {
      const parsed = JSON.parse(body) as {
        stream?: boolean;
        messages?: { role: string; content: string }[];
      };
      chatRequests.push({ stream: parsed.stream === true, body: parsed });
      if (parsed.stream !== true) {
        // The non-streaming completion the summarisation call reads. The summary stays short
        // on purpose: compaction only helps the plan when what replaces the turns is smaller.
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              { message: { role: 'assistant', content: 'The earlier turns are summarised.' } },
            ],
          }),
        );
        return;
      }
      const scripted = completions === 0 ? options.toolCalls : undefined;
      completions += 1;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      if (scripted !== undefined) {
        // The call arrives the way the vendor sends it: id and name whole, the arguments
        // split across two deltas, so the provider reassembles fragments in the journey.
        scripted.forEach((call, index) => {
          const raw = JSON.stringify(call.arguments);
          const half = Math.ceil(raw.length / 2);
          const head = {
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index,
                      id: call.id,
                      type: 'function',
                      function: { name: call.name, arguments: raw.slice(0, half) },
                    },
                  ],
                },
              },
            ],
          };
          const tail = {
            choices: [
              { delta: { tool_calls: [{ index, function: { arguments: raw.slice(half) } }] } },
            ],
          };
          res.write(`data: ${JSON.stringify(head)}\n\n`);
          res.write(`data: ${JSON.stringify(tail)}\n\n`);
        });
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      const messages = JSON.parse(body).messages as { role: string; content: string }[];
      const lastUser = [...messages].reverse().find((message) => message.role === 'user');
      const words = `Echo of "${lastUser?.content ?? ''}" from the local stub.`.split(' ');
      const thoughts = options.thinking === undefined ? [] : options.thinking.split(' ');
      let timer: NodeJS.Timeout | undefined;
      const speak = (index: number): void => {
        const delta = index === 0 ? words[0] : ` ${words[index]}`;
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: delta } }] })}\n\n`);
        if (index + 1 >= words.length) {
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }
        timer = setTimeout(() => speak(index + 1), WORD_PAUSE_MS);
      };
      const think = (index: number): void => {
        const delta = index === 0 ? thoughts[0] : ` ${thoughts[index]}`;
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: delta } }] })}\n\n`,
        );
        if (index + 1 >= thoughts.length) {
          speak(0);
          return;
        }
        timer = setTimeout(() => think(index + 1), WORD_PAUSE_MS);
      };
      if (thoughts.length === 0) speak(0);
      else think(0);
      // The request's own close fires as soon as the body is read, so only the response
      // knows whether the client went away before the last word.
      res.on('close', () => {
        if (!res.writableEnded && timer !== undefined) clearTimeout(timer);
      });
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the stub did not bind a port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    chatRequests,
    webSearches,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
