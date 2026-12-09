import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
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

async function listFacts(window: Page, types: string[]): Promise<unknown[]> {
  const listed = (await invoke(window, 'facts.list', { types })) as {
    facts: { payload: unknown }[];
  };
  return listed.facts.map((f) => f.payload);
}

test('the chat journey starts a session, sends a prompt, and records the facts', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    await expect(conversation.getByText('Ask anything to start a session')).toBeVisible();

    // Check that the chat records the opened fact.
    await expect.poll(() => listFacts(window, ['chat-ui.opened'])).toHaveLength(1);

    // Send a prompt.
    const prompt = window.getByRole('textbox', { name: 'Prompt', exact: true });
    await prompt.fill('Hello, world');
    await prompt.press('Enter');

    // Check that the prompt was recorded.
    await expect
      .poll(() => listFacts(window, ['chat-ui.promptSubmitted']))
      .toContainEqual({ text: 'Hello, world' });

    // The full journey with streaming, stop, fork, and compaction will be built out
    // once the flows are fully wired and the provider is implemented.
  } finally {
    await app.close();
    disposeHome(home);
  }
});
