import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { startOmlxStub } from './omlxStubServer';
import type { OmlxStub } from './omlxStubServer';
import { openInspectorView } from './inspector';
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

const pointAtOmlxStub = async (window: Page, stub: OmlxStub): Promise<void> => {
  const saved = (await invoke(window, 'extensions.settings.save', {
    extensionId: 'omlx.provider',
    values: { baseUrl: stub.baseUrl },
  })) as { status: string };
  expect(saved.status).toBe('saved');
};

const send = async (window: Page, text: string): Promise<void> => {
  const prompt = window.getByRole('textbox', { name: 'Prompt', exact: true });
  await prompt.fill(text);
  await prompt.press('Enter');
};

test('the web-search journey decides a gated search from Approvals, and the turn answers from the stub stack', async () => {
  // The search is gated: it waits on a human, and only the decision runs it — against the
  // loopback stack, never the network.
  test.setTimeout(180_000);
  const home = makeHome();
  const model = await startOmlxStub({
    toolCalls: [
      { id: 'call-search', name: 'websearch.search', arguments: { query: 'anvil desktop core' } },
    ],
    webSearchResults: [
      { title: 'Anvil', url: 'https://anvil.test/', snippet: 'A local desktop core.' },
    ],
  });
  const app: ElectronApplication = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, model);
    // The websearch capability reaches its own stack: point it at the stub too.
    const saved = (await invoke(window, 'extensions.settings.save', {
      extensionId: 'anvil.websearch',
      values: { baseUrl: model.baseUrl },
    })) as { status: string };
    expect(saved.status).toBe('saved');
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });

    await send(window, 'Search for anvil.');

    // The gated search waits on a human before the turn can go on: the queue carries it,
    // and the stack has heard nothing.
    await openInspectorView(window, 'Approvals');
    const queue = window.getByRole('tabpanel', { name: 'Approvals', exact: true });
    await expect(queue.getByText('context.executeTool', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    expect(model.webSearches).toEqual([]);

    // The decision comes from the dropdown beside Approve: the session scope decides this
    // call and exempts the operation for the rest of the session.
    await queue
      .getByRole('button', { name: 'More ways to approve context.executeTool', exact: true })
      .click();
    await queue.getByRole('menuitem', { name: 'Approve in this session', exact: true }).click();
    await expect(queue.getByText('No pending approvals', { exact: true })).toBeVisible({
      timeout: 30_000,
    });

    // The decision ran the frozen search against the stub stack, fed its results back, and
    // the turn answered.
    await expect(
      conversation.getByText('Echo of "Search for anvil." from the local stub.', { exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    expect(model.webSearches).toEqual([{ query: 'anvil desktop core' }]);
    const messages = (model.chatRequests[1]?.body.messages ?? []) as {
      role: string;
      content: string;
    }[];
    const toolMessage = messages.find((message) => message.role === 'tool');
    expect(toolMessage?.content ?? '').toContain('A local desktop core.');

    // The thread keeps the tool path: the call and its result inside once it lands.
    await conversation.locator('.cv-tool-fold-toggle').click();
    const call = conversation.locator('.cv-tool-call', { hasText: 'websearch.search' });
    await expect(call).toHaveAttribute('data-state', 'completed');
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0);
  } finally {
    await app.close();
    await model.close();
    disposeHome(home);
  }
});
