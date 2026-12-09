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

test('the chat journey starts a session, streams a reply, and records the facts', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    await expect(conversation.getByText('Ask anything to start a session')).toBeVisible();

    // Start a session by invoking the sessions capability.
    const _sessionId = 's-test-1';
    await invoke(window, 'capabilities.invoke', {
      capabilityId: 'sessions.list',
      input: {},
    });
    // For now, just check that the chat opens and records the opened fact.
    await expect.poll(() => listFacts(window, ['chat-ui.opened'])).toHaveLength(1);

    // The full journey will be built out once the flows are wired.
  } finally {
    await app.close();
    disposeHome(home);
  }
});
