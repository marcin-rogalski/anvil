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

async function listPayloads(window: Page, type: string): Promise<unknown[]> {
  const listed = (await invoke(window, 'facts.list', { types: [type] })) as {
    facts: { payload: unknown }[];
  };
  return listed.facts.map((fact) => fact.payload);
}

test('the chat draws what its show capabilities feed it and records what the person does', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    await expect(conversation.getByText('Ask anything to start a session')).toBeVisible();
    await expect.poll(() => listPayloads(window, 'chat-ui.opened')).toHaveLength(1);

    const now = new Date().toISOString();
    await invoke(window, 'capabilities.invoke', {
      capabilityId: 'chat-ui.showSessions',
      input: {
        sessions: [
          {
            id: 's-1',
            title: 'Digest for Tuesday',
            status: 'idle',
            isUnread: false,
            isPinned: false,
            updatedAt: now,
          },
        ],
      },
    });
    await invoke(window, 'capabilities.invoke', {
      capabilityId: 'chat-ui.showConversation',
      input: {
        sessionId: 's-1',
        entries: [
          {
            kind: 'exchange',
            id: 'e-1',
            prompt: 'Run the digest.',
            promptedAt: now,
            activity: [],
            reply: { state: 'done', text: 'One dropped webhook.', finishedAt: now },
          },
        ],
        queuedPrompts: [],
      },
    });

    const sessions = window.getByRole('complementary', { name: 'Sessions', exact: true });
    await expect(
      sessions.getByRole('button', { name: 'Digest for Tuesday', exact: true }),
    ).toBeVisible();
    await expect(conversation.getByText('One dropped webhook.', { exact: true })).toBeVisible();

    const prompt = window.getByRole('textbox', { name: 'Prompt', exact: true });
    await prompt.fill('And the sensors?');
    await prompt.press('Enter');
    await expect(prompt).toHaveValue('');
    await expect
      .poll(() => listPayloads(window, 'chat-ui.promptSubmitted'))
      .toEqual([{ sessionId: 's-1', text: 'And the sensors?' }]);

    await sessions.getByRole('button', { name: 'Digest for Tuesday', exact: true }).hover();
    await sessions.getByRole('button', { name: 'Pin Digest for Tuesday', exact: true }).click();
    await expect
      .poll(() => listPayloads(window, 'chat-ui.pinToggled'))
      .toEqual([{ sessionId: 's-1', isPinned: true }]);
  } finally {
    await app.close();
    disposeHome(home);
  }
});
