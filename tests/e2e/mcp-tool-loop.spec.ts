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

interface LoggedFact {
  readonly id: string;
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

async function listFacts(window: Page, types: string[]): Promise<LoggedFact[]> {
  const listed = (await invoke(window, 'facts.list', { types })) as { facts: LoggedFact[] };
  return listed.facts;
}

const pointAtOmlxStub = async (window: Page, stub: OmlxStub): Promise<void> => {
  const saved = (await invoke(window, 'extensions.settings.save', {
    extensionId: 'omlx.provider',
    values: { baseUrl: stub.baseUrl },
  })) as { status: string };
  expect(saved.status).toBe('saved');
};

const registerServer = async (
  window: Page,
  stub: McpStub,
  id: string,
  trustClass: 'free' | 'gated',
): Promise<void> => {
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
          class: trustClass,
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

const replyTo = (prompt: string): string => `Echo of "${prompt}" from the local stub.`;

test('a registered server is discovered and its tools ride the routing table', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const stub = await startMcpStub();
  const app: ElectronApplication = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await registerServer(window, stub, 'srv-e2e', 'gated');

    const listed = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'mcp.listTools',
      input: {},
    })) as {
      status: string;
      output: { servers: { serverId: string; state: string; tools: { name: string }[] }[] };
    };
    expect(listed.status).toBe('invoked');
    expect(listed.output.servers[0]).toMatchObject({ serverId: 'srv-e2e', state: 'connected' });
    expect(listed.output.servers[0]?.tools.map((tool) => tool.name)).toEqual(['add']);

    const connected = await listFacts(window, ['mcp.server.connected']);
    expect(connected[0]?.payload).toMatchObject({ serverId: 'srv-e2e', toolCount: 1 });

    const definitions = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'mcp.toolDefinitions',
      input: {},
    })) as {
      output: {
        tools: { function: { name: string } }[];
        routes: { name: string; serverId: string; tool: string; class: string }[];
      };
    };
    expect(definitions.output.tools[0]?.function.name).toBe('srv-e2e--add');
    expect(definitions.output.routes[0]).toMatchObject({
      name: 'srv-e2e--add',
      serverId: 'srv-e2e',
      tool: 'add',
      class: 'gated',
    });
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test("a free server's call runs inside the turn and feeds its result back", async () => {
  test.setTimeout(180_000);
  const home = makeHome();
  const model = await startOmlxStub({
    toolCalls: [{ id: 'call-1', name: 'srv-free--add', arguments: { a: 2, b: 2 } }],
  });
  const stub = await startMcpStub();
  const app: ElectronApplication = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, model);
    await registerServer(window, stub, 'srv-free', 'free');
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });

    await send(window, 'Add two and two.');
    await expect(conversation.getByText(replyTo('Add two and two.'), { exact: true })).toBeVisible({
      timeout: 60_000,
    });

    // The path folds to one row; opening it shows the call and the result the server gave.
    await conversation.locator('.cv-tool-fold-toggle').click();
    const call = conversation.locator('.cv-tool-call', { hasText: 'srv-free--add' });
    await expect(call).toHaveAttribute('data-state', 'completed');
    await expect(call.locator('.cv-step-meta')).toHaveText('4');

    // The wire carried the call to the server, and only the routed tool ran.
    expect(stub.calls).toEqual([{ name: 'add', args: { a: 2, b: 2 } }]);

    // The log carries the hop and its landed result.
    const toolCalls = await listFacts(window, ['session.toolCalls']);
    expect(toolCalls[0]?.payload.calls).toMatchObject([
      { id: 'call-1', name: 'srv-free--add', arguments: { a: 2, b: 2 } },
    ]);
    const results = await listFacts(window, ['session.toolResults']);
    expect(results[0]?.payload.results).toMatchObject([
      { callId: 'call-1', state: 'completed', text: '4' },
    ]);
    const called = await listFacts(window, ['mcp.tool.called']);
    expect(called[0]?.payload).toMatchObject({
      serverId: 'srv-free',
      tool: 'add',
      state: 'completed',
    });
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0);
  } finally {
    await app.close();
    await model.close();
    await stub.close();
    disposeHome(home);
  }
});

test("a gated server's call waits on the approval and runs when the person approves", async () => {
  test.setTimeout(180_000);
  const home = makeHome();
  const model = await startOmlxStub({
    toolCalls: [{ id: 'call-9', name: 'srv-gated--add', arguments: { a: 1, b: 6 } }],
  });
  const stub = await startMcpStub();
  const app: ElectronApplication = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, model);
    await registerServer(window, stub, 'srv-gated', 'gated');
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });

    await send(window, 'Add one and six.');

    // The call waits on a human: the queue carries the operation, and the server heard
    // nothing until the decision arrives.
    await openInspectorView(window, 'Approvals');
    const queue = window.getByRole('tabpanel', { name: 'Approvals', exact: true });
    await expect(queue.getByText('context.executeTool', { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(queue.getByText('anvil.context', { exact: true })).toBeVisible();
    expect(stub.calls).toEqual([]);
    await expect(conversation.getByText(replyTo('Add one and six.'), { exact: true })).toHaveCount(
      0,
    );

    // The decision runs the frozen call, and the turn goes on without the person.
    await queue.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(conversation.getByText(replyTo('Add one and six.'), { exact: true })).toBeVisible({
      timeout: 60_000,
    });
    expect(stub.calls).toEqual([{ name: 'add', args: { a: 1, b: 6 } }]);
    await expect(queue.getByText('No pending approvals', { exact: true })).toBeVisible();

    const results = await listFacts(window, ['session.toolResults']);
    expect(results[0]?.payload.results).toMatchObject([
      { callId: 'call-9', state: 'completed', text: '7' },
    ]);
    await conversation.locator('.cv-tool-fold-toggle').click();
    const call = conversation.locator('.cv-tool-call', { hasText: 'srv-gated--add' });
    await expect(call).toHaveAttribute('data-state', 'completed');
    await expect(call.locator('.cv-step-meta')).toHaveText('7');
  } finally {
    await app.close();
    await model.close();
    await stub.close();
    disposeHome(home);
  }
});

test("a gated call decided from the queue's dropdown still runs, and the grant persists", async () => {
  test.setTimeout(180_000);
  const home = makeHome();
  const model = await startOmlxStub({
    toolCalls: [{ id: 'call-9', name: 'srv-gated--add', arguments: { a: 1, b: 6 } }],
  });
  const stub = await startMcpStub();
  const app: ElectronApplication = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, model);
    await registerServer(window, stub, 'srv-gated', 'gated');
    await openSurface(window, 'Chat');
    await send(window, 'Add one and six.');
    await openInspectorView(window, 'Approvals');
    const queue = window.getByRole('tabpanel', { name: 'Approvals', exact: true });
    await expect(queue.getByText('context.executeTool', { exact: true })).toBeVisible({
      timeout: 30_000,
    });

    // The chevron beside Approve carries the two grant scopes; the persistent one lands in
    // the app preferences, where the gate reads it on every future routing.
    await queue
      .getByRole('button', { name: 'More ways to approve context.executeTool', exact: true })
      .click();
    await queue.getByRole('menuitem', { name: 'Always approve', exact: true }).click();
    await expect(queue.getByText('No pending approvals', { exact: true })).toBeVisible();

    const preferences = (await invoke(window, 'preferences.get', {})) as {
      preferences: { alwaysApprovedOperationIds: string[] };
    };
    expect(preferences.preferences.alwaysApprovedOperationIds).toContain('context.executeTool');

    // The decision ran the frozen call like any other: the grant changed the gate, not
    // the decision's own execution.
    await expect
      .poll(() => stub.calls, { timeout: 30_000 })
      .toEqual([{ name: 'add', args: { a: 1, b: 6 } }]);
  } finally {
    await app.close();
    await model.close();
    await stub.close();
    disposeHome(home);
  }
});
