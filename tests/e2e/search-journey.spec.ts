import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { startOmlxStub } from './omlxStubServer';
import { openSurface } from './surface';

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

const ATACAMA = 'the telescopes of the Atacama plateau';
const SATURDAY = 'a shopping list for Saturday';

// A turn is settled when the working glyph is gone; the next prompt then starts cleanly.
async function settled(window: Page): Promise<void> {
  await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0, {
    timeout: 20000,
  });
}

const send = async (window: Page, text: string): Promise<void> => {
  const prompt = window.getByRole('textbox', { name: 'Prompt', exact: true });
  await prompt.fill(text);
  await prompt.press('Enter');
};

test('a person finds an old conversation by search in the chat, and log.search finds it too', async () => {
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

    await openSurface(window, 'Chat');
    await send(window, ATACAMA);
    await settled(window);
    await window.getByRole('button', { name: 'New session', exact: true }).click();
    await send(window, SATURDAY);
    await settled(window);

    // The search box runs the log's search: the match is the Atacama conversation, the
    // other session drops out of the list while the needle stands.
    const search = window.getByRole('textbox', { name: 'Search sessions', exact: true });
    await search.fill('atacama');
    const matches = window.locator('.anvil-list-item', { hasText: 'Atacama' });
    await expect(matches).toBeVisible({ timeout: 15000 });
    await expect(window.locator('.anvil-list-item', { hasText: 'Saturday' })).toHaveCount(0);
    await expect(window.locator('.cv-session-snippet')).toContainText('Atacama');

    // Opening the match shows the old conversation.
    await matches.click();
    await expect(window.locator('.cv-reply', { hasText: 'Echo of' })).toBeVisible({
      timeout: 15000,
    });

    // The MCP surface finds the same conversation through the same log.
    const status = (await invoke(window, 'system.status', {})) as { mcpAddress: string | null };
    expect(status.mcpAddress).not.toBeNull();
    const client = new Client({ name: 'journey-agent', version: '1.0.0' }, { capabilities: {} });
    await client.connect(new StreamableHTTPClientTransport(new URL(status.mcpAddress ?? '')));
    try {
      const found = await callTool(client, 'log.search', { query: 'atacama' });
      const hits = found.hits as {
        fact: { type: string; payload: Record<string, unknown> };
        snippet: string;
      }[];
      const prompt = hits.find(
        (hit) =>
          hit.fact.type === 'session.prompt.submitted' &&
          String(hit.fact.payload.text ?? '').includes('Atacama'),
      );
      expect(prompt).toBeDefined();
      expect(prompt?.snippet).toContain('Atacama');
    } finally {
      await client.close();
    }

    // Clearing the needle restores the list.
    await search.fill('');
    await expect(window.locator('.anvil-list-item', { hasText: 'Saturday' })).toBeVisible({
      timeout: 15000,
    });
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});
