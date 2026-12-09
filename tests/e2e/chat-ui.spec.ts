import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { startOmlxStub } from './omlxStubServer';
import type { OmlxStub } from './omlxStubServer';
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

// The provider reads its base URL from its settings; the journey points it at the stub.
const pointAtOmlxStub = async (window: Page, stub: OmlxStub): Promise<void> => {
  const saved = (await invoke(window, 'extensions.settings.save', {
    extensionId: 'omlx.provider',
    values: { baseUrl: stub.baseUrl },
  })) as { status: string };
  expect(saved.status).toBe('saved');
};

test('the chat draws what its show capabilities feed it and records what the person does', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    await expect(
      window.getByText('Ask anything to start a session', { exact: true }),
    ).toBeVisible();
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

    // Pin before any prompt: the flows re-feed the session list from the log, and s-1 lives
    // only in the feed above, so one flow run and the row is gone.
    await sessions.getByRole('button', { name: 'Digest for Tuesday', exact: true }).hover();
    await sessions.getByRole('button', { name: 'Pin Digest for Tuesday', exact: true }).click();
    await expect
      .poll(() => listPayloads(window, 'chat-ui.pinToggled'))
      .toEqual([{ sessionId: 's-1', isPinned: true }]);

    // The picker opens on the first model the server lists, and the prompt carries it.
    await expect(window.locator('.cv-model')).toHaveText('stub-chat', { timeout: 20_000 });
    const prompt = window.getByRole('textbox', { name: 'Prompt', exact: true });
    await prompt.fill('And the sensors?');
    await prompt.press('Enter');
    await expect(prompt).toHaveValue('');
    await expect
      .poll(() => listPayloads(window, 'chat-ui.promptSubmitted'))
      .toEqual([
        { sessionId: 's-1', text: 'And the sensors?', model: 'stub-chat', contextTokens: 8192 },
      ]);

    // The flow the view drives from the canvas answers the same fact: the reply is recorded
    // and the conversation re-fed with it, so the completed exchange reaches the view.
    await expect
      .poll(() => listPayloads(window, 'session.reply.completed'))
      .toEqual([expect.objectContaining({ sessionId: 's-1' })]);
    await expect(
      conversation
        .getByText('Echo of "And the sensors?" from the local stub.', { exact: true })
        .first(),
    ).toBeVisible();
  } finally {
    await app.close();
    disposeHome(home);
  }
});

test('at the smallest window the composer keeps a usable width beside the sessions', async () => {
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 720, height: 480 });
    await openSurface(window, 'Chat');
    const dock = await window.locator('.cv-dock').boundingBox();
    const sessions = await window
      .getByRole('complementary', { name: 'Sessions', exact: true })
      .boundingBox();
    if (dock === null || sessions === null)
      throw new Error('the composer or the sessions are hidden');
    expect(dock.width).toBeGreaterThanOrEqual(320);
    expect(dock.x).toBeGreaterThanOrEqual(sessions.x + sessions.width);
  } finally {
    await app.close();
    disposeHome(home);
  }
});
