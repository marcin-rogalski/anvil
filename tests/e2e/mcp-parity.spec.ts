import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { startOmlxStub } from './omlxStubServer';

interface PreloadBridge {
  invoke(channel: string, request: unknown): Promise<unknown>;
}

function invoke(window: Page, channel: string, request: unknown): Promise<unknown> {
  return window.evaluate(
    ([name, body]) => (window as unknown as { anvil: PreloadBridge }).anvil.invoke(name, body),
    [channel, request] as const,
  );
}

async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const raw = await client.callTool({ name, arguments: args });
  const result = CallToolResultSchema.parse(raw);
  expect(result.isError ?? false).toBe(false);
  const first = (result.content as ReadonlyArray<{ type: string; text?: string }>)[0];
  expect(first?.type).toBe('text');
  return JSON.parse(first?.text ?? '{}') as Record<string, unknown>;
}

const outputOf = (result: Record<string, unknown>): Record<string, unknown> =>
  result.output as Record<string, unknown>;

test('a session lists and a prompt travels over MCP through the same capabilities', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  const window = await app.firstWindow();
  try {
    const saved = (await invoke(window, 'extensions.settings.save', {
      extensionId: 'omlx.provider',
      values: { baseUrl: stub.baseUrl },
    })) as { status: string };
    expect(saved.status).toBe('saved');
    const status = (await invoke(window, 'system.status', {})) as { mcpAddress: string | null };
    expect(status.mcpAddress).not.toBeNull();
    const client = new Client({ name: 'journey-agent', version: '1.0.0' }, { capabilities: {} });
    await client.connect(new StreamableHTTPClientTransport(new URL(status.mcpAddress ?? '')));
    try {
      const listed = await callTool(client, 'capabilities.invoke', {
        capabilityId: 'sessions.list',
        input: {},
      });
      expect(listed.status).toBe('invoked');
      expect(Array.isArray(outputOf(listed).sessions)).toBe(true);

      const emitted = await callTool(client, 'events.emit', {
        type: 'chat-ui.promptSubmitted',
        payload: { text: 'Over MCP' },
      });
      expect(emitted.status).toBe('recorded');

      // The emitted fact drives the same flow the view drives: the session arrives with a reply.
      let sessionId = '';
      await expect
        .poll(async () => {
          const again = await callTool(client, 'capabilities.invoke', {
            capabilityId: 'sessions.list',
            input: {},
          });
          const sessions = outputOf(again).sessions as { id: string; title: string }[];
          const found = sessions.find((session) => session.title === 'Over MCP');
          sessionId = found?.id ?? '';
          return sessionId !== '';
        })
        .toBe(true);
      // The session appears as the turn starts; the reply lands once the stream closes.
      await expect
        .poll(async () => {
          const polled = await callTool(client, 'capabilities.invoke', {
            capabilityId: 'sessions.getHistory',
            input: { sessionId },
          });
          const polledEntries = outputOf(polled).entries as {
            reply?: { state: string };
          }[];
          return polledEntries[0]?.reply?.state ?? '';
        })
        .toBe('done');
      const history = await callTool(client, 'capabilities.invoke', {
        capabilityId: 'sessions.getHistory',
        input: { sessionId },
      });
      const entries = outputOf(history).entries as {
        kind: string;
        reply?: { state: string; text: string };
      }[];
      expect(entries[0]?.reply?.text).toContain('Over MCP');
    } finally {
      await client.close();
    }
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});
