import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome, seedOmlxSettings, startStubOmlx } from './chatHarness';

// Forty long chunks: the message log outgrows the window, so only a view that follows
// its tail ends up at the bottom.
const CHUNKS = Array.from({ length: 40 }, (_unused, index) => `word${index} `.repeat(4));

test('the message log follows the reply to its tail while it streams', async () => {
  test.setTimeout(180_000);
  const home = makeHome();
  const stub = await startStubOmlx({ chunks: CHUNKS, chunkDelayMs: 120 });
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
    await window.getByLabel('Model', { exact: true }).selectOption({ label: 'stub-full' });
    await window.getByPlaceholder('Write a message…').fill('tail test');
    await window.getByRole('button', { name: 'Send', exact: true }).click();

    const log = window.getByRole('log', { name: 'Messages' });
    const slackFromTail = (): Promise<number> =>
      log.evaluate((element) => element.scrollHeight - element.scrollTop - element.clientHeight);

    // Mid-stream: the newest text stays in view as it arrives.
    await expect(log.locator('.chat-assistant').last()).toContainText('word3', { timeout: 20000 });
    await expect.poll(slackFromTail).toBeLessThan(80);

    await expect(window.getByRole('button', { name: 'Stop', exact: true })).toBeDisabled({
      timeout: 30000,
    });
    // The log really overflowed, so the tail check below is not vacuous.
    expect(await log.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
    await expect.poll(slackFromTail).toBeLessThan(80);
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});
