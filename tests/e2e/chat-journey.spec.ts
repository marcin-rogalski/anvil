import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  disposeHome,
  factField,
  launchAnvil,
  makeHome,
  queryFacts,
  seedOmlxSettings,
  startStubOmlx,
  turnTraceOf,
} from './chatHarness';
import { openInspectorView } from './inspector';

test('the chat journey selects a model, streams a reply and shows the turn in the log', async () => {
  // Launch, a stubbed provider and a full turn: the 30s default cannot hold them.
  test.setTimeout(180_000);
  const home = makeHome();
  // A slow drip: the stop button stays enabled for seconds, wide enough to observe.
  const stub = await startStubOmlx({
    chunks: ['ALPHA ', 'BETA omega', ' gamma', ' delta', ' epsilon'],
    chunkDelayMs: 900,
  });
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
    await window.getByPlaceholder('Write a message…').fill('hello stub');
    await window.getByRole('button', { name: 'Send', exact: true }).click();

    // The first chunk lands while the turn is still open: the stream renders live.
    const bubble = window.locator('.chat-message.chat-assistant').last();
    await expect(bubble).toContainText('ALPHA', { timeout: 15000 });
    await expect(window.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled();

    // The turn lives outside the view: Settings unmounts the chat surface, and coming
    // back keeps the stream and its stop button alive.
    await window.getByRole('tab', { name: 'Settings', exact: true }).click();
    await window.getByRole('tab', { name: 'Chat', exact: true }).click();
    await expect(bubble).toContainText('ALPHA');
    await expect(window.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled();

    // The finished reply is a fact the thread folds into the conversation.
    await expect(window.getByRole('button', { name: 'Stop', exact: true })).toBeDisabled({
      timeout: 15000,
    });
    const messages = window.getByRole('log', { name: 'Messages' });
    await expect(messages.locator('.chat-user').last()).toContainText('hello stub');
    await expect(messages.locator('.chat-assistant').last()).toContainText(
      'ALPHA BETA omega gamma delta epsilon',
    );

    // Message times are formatted for reading, not the log's raw instants.
    const timeText = await messages.locator('.chat-time').last().textContent();
    expect(timeText).not.toBeNull();
    expect(timeText ?? '').not.toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // The stub received the planned messages, not the view's words alone.
    expect(stub.chatRequests[0]?.model).toBe('stub-full');
    expect(stub.chatRequests[0]?.messages.some((message) => message.content === 'hello stub')).toBe(
      true,
    );

    // One turn is one waterfall: the prompt opens it and the run fills it.
    const dbPath = join(home, 'anvil.db');
    const trace = turnTraceOf(dbPath, 'hello stub');
    await openInspectorView(window, 'Log explorer');
    await window.getByLabel('Trace', { exact: true }).fill(trace);
    const waterfall = window.locator('.anvil-trace-waterfall');
    await expect(waterfall).toBeVisible({ timeout: 10000 });
    const rows = await waterfall.locator('.anvil-trace-row-type').allTextContents();
    expect(rows[0]).toBe('chat.prompt');
    expect(rows.filter((row) => row === 'node.started')).toHaveLength(4);
    expect(rows).toContain('reply.completed');
    expect(rows.at(-1)).toBe('flow.run.completed');

    const facts = queryFacts(dbPath).filter((fact) => fact.traceId === trace);
    expect(
      facts
        .filter((fact) => fact.type === 'node.started')
        .map((fact) => factField(fact.payload, 'nodeId')),
    ).toEqual(['session', 'context', 'provider', 'reply']);
    expect(
      facts
        .filter((fact) => fact.type === 'capability.invoked')
        .map((fact) => factField(fact.payload, 'capabilityId')),
    ).toEqual(['session.info', 'context.build', 'provider.chat', 'reply.complete']);
    // The bounded-log claim holds in the real path: two stream facts, not one per chunk.
    expect(facts.filter((fact) => fact.type.startsWith('stream.'))).toHaveLength(2);
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});
