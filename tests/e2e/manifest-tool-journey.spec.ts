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

test('a manifest tool lists in the plan and executes inside the turn, free of approvals', async () => {
  // The clock is the first manifest tool: the first boot registers it through the loaded
  // fact (or the directory's catch-up from the log), and a free tool never waits on a human.
  test.setTimeout(180_000);
  const home = makeHome();
  const model = await startOmlxStub({
    toolCalls: [{ id: 'call-clock', name: 'clock.currentTime', arguments: {} }],
  });
  const app: ElectronApplication = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, model);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });

    await send(window, 'What time is it?');

    // The turn answers without a decision: the free tool ran inside it.
    await expect(
      conversation.getByText('Echo of "What time is it?" from the local stub.', { exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0);

    // Listed: the first completion carried the clock's definition in its tools.
    const tools = model.chatRequests[0]?.body.tools as { function: { name: string } }[] | undefined;
    expect(tools?.map((tool) => tool.function.name)).toContain('clock.currentTime');

    // Executed: the second completion fed the tool's answer back to the model.
    const messages = (model.chatRequests[1]?.body.messages ?? []) as {
      role: string;
      content: string;
    }[];
    const toolMessage = messages.find((message) => message.role === 'tool');
    expect(toolMessage?.content ?? '').toMatch(/\d{4}-\d{2}-\d{2}, \d{2}:\d{2}:\d{2}/);

    // The thread keeps the tool path: the call completed inside the turn.
    await conversation.locator('.cv-tool-fold-toggle').click();
    const call = conversation.locator('.cv-tool-call', { hasText: 'clock.currentTime' });
    await expect(call).toHaveAttribute('data-state', 'completed');

    // And nothing waited on Approvals on the way.
    await openInspectorView(window, 'Approvals');
    const queue = window.getByRole('tabpanel', { name: 'Approvals', exact: true });
    await expect(queue.getByText('No pending approvals', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
  } finally {
    await app.close();
    await model.close();
    disposeHome(home);
  }
});
