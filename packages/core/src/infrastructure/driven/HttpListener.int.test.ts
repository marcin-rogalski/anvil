import { once } from 'node:events';
import { createServer, type Server } from 'node:net';
import { describe, expect, it } from 'vitest';
import type { WebhookRequestDto } from '../dtos/WebhookRequestDto';
import { HttpListener } from './HttpListener';

describe('HttpListener', () => {
  it('hands a request to the handler as a DTO and writes the answer back', async () => {
    const seen: WebhookRequestDto[] = [];
    const listener = new HttpListener({ port: 0 });
    await listener.start(async (request) => {
      seen.push(request);
      return { status: 202 };
    });
    try {
      const response = await fetch(
        `http://127.0.0.1:${listener.boundPort}/hooks/echo?since=5&tag=a&tag=b`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-shared-secret': 's3cret' },
          body: '{"text":"hello"}',
        },
      );
      expect(response.status).toBe(202);
      expect(seen).toHaveLength(1);
      const request = seen[0];
      expect(request?.method).toBe('POST');
      expect(request?.path).toBe('/hooks/echo');
      expect(request?.query).toEqual({ since: '5', tag: 'a' });
      expect(request?.headers['x-shared-secret']).toBe('s3cret');
      expect(request?.headers['content-type']).toBe('application/json');
      expect(request?.body).toBe('{"text":"hello"}');
      expect(request?.bodyTooLarge).toBe(false);
    } finally {
      await listener.stop();
    }
  });

  it('writes the handler body as JSON', async () => {
    const listener = new HttpListener({ port: 0 });
    await listener.start(async () => ({ status: 400, body: '{"error":"schemaMismatch"}' }));
    try {
      const response = await fetch(`http://127.0.0.1:${listener.boundPort}/hooks/echo`, {
        method: 'POST',
      });
      expect(response.status).toBe(400);
      expect(response.headers.get('content-type')).toContain('application/json');
      expect(await response.text()).toBe('{"error":"schemaMismatch"}');
    } finally {
      await listener.stop();
    }
  });

  it('flags an oversized body without buffering it and lets the handler refuse', async () => {
    const listener = new HttpListener({ port: 0, maxBodyBytes: 16 });
    let seen: WebhookRequestDto | undefined;
    await listener.start(async (request) => {
      seen = request;
      return { status: 413 };
    });
    try {
      const response = await fetch(`http://127.0.0.1:${listener.boundPort}/hooks/echo`, {
        method: 'POST',
        body: 'x'.repeat(4096),
      });
      expect(response.status).toBe(413);
      expect(seen?.bodyTooLarge).toBe(true);
      expect(seen?.body).toBeUndefined();
    } finally {
      await listener.stop();
    }
  });

  it('answers 500 when the handler throws', async () => {
    const listener = new HttpListener({ port: 0 });
    await listener.start(async () => {
      throw new Error('handler down');
    });
    try {
      const response = await fetch(`http://127.0.0.1:${listener.boundPort}/hooks/echo`, {
        method: 'POST',
      });
      expect(response.status).toBe(500);
    } finally {
      await listener.stop();
    }
  });

  it('refuses a second start and stops silently when never started', async () => {
    const listener = new HttpListener({ port: 0 });
    await listener.start(async () => ({ status: 202 }));
    await expect(listener.start(async () => ({ status: 202 }))).rejects.toThrow('already started');
    await listener.stop();
    await listener.stop();
  });

  it('refuses to start when the port is already taken', async () => {
    const held = new HttpListener({ port: 0 });
    await held.start(async () => ({ status: 202 }));
    const intruder = new HttpListener({ port: held.boundPort });
    await expect(intruder.start(async () => ({ status: 202 }))).rejects.toThrow();
    await held.stop();
  });

  it('throws for the bound port before start', () => {
    const listener = new HttpListener({ port: 0 });
    expect(() => listener.boundPort).toThrow('not started');
  });

  it('hands a mounted path the raw socket and keeps the DTO fallback for the rest', async () => {
    const seen: WebhookRequestDto[] = [];
    const listener = new HttpListener({ port: 0 });
    const mountedUrls: Array<string | undefined> = [];
    listener.mount('/mcp', (request, response) => {
      mountedUrls.push(request.url);
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('raw');
    });
    await listener.start(async (request) => {
      seen.push(request);
      return { status: 202 };
    });
    try {
      const mounted = await fetch(`http://127.0.0.1:${listener.boundPort}/mcp`, {
        method: 'POST',
        body: '{"jsonrpc":"2.0"}',
      });
      expect(mounted.status).toBe(200);
      expect(await mounted.text()).toBe('raw');
      expect(mountedUrls).toEqual(['/mcp']);

      const fallback = await fetch(`http://127.0.0.1:${listener.boundPort}/hooks/echo`, {
        method: 'POST',
        body: '{"text":"hi"}',
      });
      expect(fallback.status).toBe(202);
      expect(seen).toHaveLength(1);
      expect(seen[0]?.path).toBe('/hooks/echo');
    } finally {
      await listener.stop();
    }
  });

  it('answers 500 when a mounted handler throws before writing', async () => {
    const listener = new HttpListener({ port: 0 });
    listener.mount('/mcp', () => {
      throw new Error('transport down');
    });
    await listener.start(async () => ({ status: 202 }));
    try {
      const response = await fetch(`http://127.0.0.1:${listener.boundPort}/mcp`, {
        method: 'POST',
      });
      expect(response.status).toBe(500);
    } finally {
      await listener.stop();
    }
  });

  describe('moveTo', () => {
    async function holdPort(): Promise<{ server: Server; port: number }> {
      const server = createServer();
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      if (address === null || typeof address === 'string') throw new Error('no port bound');
      return { server, port: address.port };
    }

    async function pickFreePort(): Promise<number> {
      const { server, port } = await holdPort();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      return port;
    }

    it('serves on the new port with the same handler and refuses the old one', async () => {
      const listener = new HttpListener({ port: 0 });
      await listener.start(async () => ({ status: 202 }));
      listener.mount('/mcp', (_request, response) => {
        response.writeHead(200);
        response.end('raw');
      });
      const oldPort = listener.boundPort;
      const newPort = await pickFreePort();
      try {
        await listener.moveTo(newPort);
        expect(listener.boundPort).toBe(newPort);
        expect((await fetch(`http://127.0.0.1:${newPort}/hooks/echo`)).status).toBe(202);
        expect(await (await fetch(`http://127.0.0.1:${newPort}/mcp`)).text()).toBe('raw');
        await expect(fetch(`http://127.0.0.1:${oldPort}/hooks/echo`)).rejects.toThrow();
      } finally {
        await listener.stop();
      }
    });

    it('throws for a busy port and keeps serving on the old one', async () => {
      const listener = new HttpListener({ port: 0 });
      await listener.start(async () => ({ status: 202 }));
      const oldPort = listener.boundPort;
      const { server, port: busyPort } = await holdPort();
      try {
        await expect(listener.moveTo(busyPort)).rejects.toThrow();
        expect(listener.boundPort).toBe(oldPort);
        expect((await fetch(`http://127.0.0.1:${oldPort}/hooks/echo`)).status).toBe(202);
      } finally {
        await listener.stop();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    it('starts a listener whose first bind failed', async () => {
      const { server, port: busyPort } = await holdPort();
      const listener = new HttpListener({ port: busyPort });
      try {
        await expect(listener.start(async () => ({ status: 202 }))).rejects.toThrow();
        const newPort = await pickFreePort();
        await listener.moveTo(newPort);
        expect(listener.boundPort).toBe(newPort);
        expect((await fetch(`http://127.0.0.1:${newPort}/hooks/echo`)).status).toBe(202);
      } finally {
        await listener.stop();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    it('does nothing when asked for the port it already serves', async () => {
      const listener = new HttpListener({ port: 0 });
      await listener.start(async () => ({ status: 202 }));
      try {
        await listener.moveTo(listener.boundPort);
        expect((await fetch(`http://127.0.0.1:${listener.boundPort}/x`)).status).toBe(202);
      } finally {
        await listener.stop();
      }
    });

    it('refuses to move a listener that was never started', async () => {
      await expect(new HttpListener({ port: 0 }).moveTo(1)).rejects.toThrow('not been started');
    });
  });
});
