import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { startMcpStub } from './mcpStubServer';
import type { McpStub } from './mcpStubServer';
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

const registerGatedServer = async (window: Page, stub: McpStub, id: string): Promise<void> => {
  const saved = (await invoke(window, 'extensions.settings.save', {
    extensionId: 'mcp.client',
    values: {
      servers: [
        {
          id,
          name: `Server ${id}`,
          transport: 'http',
          url: stub.url,
          headers: {},
          enabled: true,
          class: 'gated',
        },
      ],
    },
  })) as { status: string };
  expect(saved.status).toBe('saved');
};

const send = async (window: Page, text: string): Promise<void> => {
  const prompt = window.getByRole('textbox', { name: 'Prompt', exact: true });
  await prompt.fill(text);
  await prompt.press('Enter');
};

test('the approval-turn journey decides a gated call from the Approvals dropdown, and the turn answers', async () => {
  // Startup, a gated call, a dropdown decision and the turn that follows: the 30s default
  // cannot hold them.
  test.setTimeout(180_000);
  const home = makeHome();
  const model = await startOmlxStub({
    toolCalls: [{ id: 'call-9', name: 'srv-journey--add', arguments: { a: 1, b: 6 } }],
  });
  const stub = await startMcpStub();
  const app: ElectronApplication = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, model);
    await registerGatedServer(window, stub, 'srv-journey');
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });

    await send(window, 'Add one and six.');

    // The call waits on a human before the turn can go on: the queue carries it, and the
    // server has heard nothing.
    await openInspectorView(window, 'Approvals');
    const queue = window.getByRole('tabpanel', { name: 'Approvals', exact: true });
    await expect(queue.getByText('context.executeTool', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    expect(stub.calls).toEqual([]);
    await expect(
      conversation.getByText('Echo of "Add one and six." from the local stub.', { exact: true }),
    ).toHaveCount(0);

    // The decision comes from the dropdown beside Approve: the session scope decides this
    // call and exempts the operation for the rest of the session.
    await queue
      .getByRole('button', { name: 'More ways to approve context.executeTool', exact: true })
      .click();
    await queue.getByRole('menuitem', { name: 'Approve in this session', exact: true }).click();
    await expect(queue.getByText('No pending approvals', { exact: true })).toBeVisible({
      timeout: 30_000,
    });

    // The decision ran the frozen call, fed its result back, and the turn answered.
    await expect(
      conversation.getByText('Echo of "Add one and six." from the local stub.', { exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    expect(stub.calls).toEqual([{ name: 'add', args: { a: 1, b: 6 } }]);

    // The thread keeps the tool path: one row while it waits, the call and its result
    // inside once it lands.
    await conversation.locator('.cv-tool-fold-toggle').click();
    const call = conversation.locator('.cv-tool-call', { hasText: 'srv-journey--add' });
    await expect(call).toHaveAttribute('data-state', 'completed');
    await expect(call.locator('.cv-step-meta')).toHaveText('7');
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0);
  } finally {
    await app.close();
    await model.close();
    await stub.close();
    disposeHome(home);
  }
});
