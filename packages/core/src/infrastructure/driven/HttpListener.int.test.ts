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
});
