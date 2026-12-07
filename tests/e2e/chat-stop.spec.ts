import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  disposeHome,
  launchAnvil,
  makeHome,
  queryFacts,
  seedOmlxSettings,
  startStubOmlx,
  turnTraceOf,
} from './chatHarness';

// Twelve chunks at 400ms: the stop lands mid-stream with room to observe the partial.
const CHUNKS = Array.from({ length: 12 }, (_unused, index) => `chunk${index} `);

test('stopping a turn keeps the partial reply and records the abort', async () => {
  test.setTimeout(180_000);
  const home = makeHome();
  const stub = await startStubOmlx({ chunks: CHUNKS, chunkDelayMs: 400 });
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Chat', exact: true })).toBeVisible({
      timeout: 15000,
    });
    seedOmlxSettings(join(home, 'anvil.db'), stub.baseUrl);
    // Chat is the landing surface, so it read the empty settings before the seed: reload it.
    await window.reload();
    await window.getByRole('tab', { name: 'Chat', exact: true }).click();
    await window.getByLabel('Model', { exact: true }).selectOption({ label: 'stub-lean' });
    await window.getByPlaceholder('Write a message…').fill('stop me');
    await window.getByRole('button', { name: 'Send', exact: true }).click();

    const bubble = window.locator('.chat-message.chat-assistant').last();
    await expect(bubble).toContainText('chunk2', { timeout: 20000 });
    await window.getByRole('button', { name: 'Stop', exact: true }).click();

    // The partial stays on screen, tagged as stopped; nothing completes after it.
    await expect(bubble).toContainText('stopped', { timeout: 10000 });
    const partial = await bubble.locator('.chat-text').textContent();
    expect(partial?.startsWith('chunk0')).toBe(true);
    await expect(bubble).toContainText('chunk2');
    await window.waitForTimeout(1200);
    await expect(bubble).toContainText('chunk2');
    expect(partial?.includes('chunk5')).toBe(false);

    // The log records the abort on the turn's trace, and no completion after it.
    const dbPath = join(home, 'anvil.db');
    const trace = turnTraceOf(dbPath, 'stop me');
    const facts = queryFacts(dbPath).filter((fact) => fact.traceId === trace);
    expect(facts.some((fact) => fact.type === 'stream.aborted')).toBe(true);
    expect(facts.some((fact) => fact.type === 'stream.completed')).toBe(false);
    expect(facts.some((fact) => fact.type === 'reply.completed')).toBe(false);
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});
