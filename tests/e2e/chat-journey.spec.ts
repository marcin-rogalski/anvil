import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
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

const send = async (window: Page, text: string): Promise<void> => {
  const prompt = window.getByRole('textbox', { name: 'Prompt', exact: true });
  await prompt.fill(text);
  await prompt.press('Enter');
};

test('the chat journey streams a reply, stops one, forks, compacts and restarts', async () => {
  test.setTimeout(240_000);
  const home = makeHome();
  let app: ElectronApplication = await launchAnvil(home, '0');
  try {
    let window = await app.firstWindow();
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    await expect(
      window.getByText('Ask anything to start a session', { exact: true }),
    ).toBeVisible();

    // One turn: the prompt streams back as the stub speaks it, word by word.
    await send(window, 'Hello, world');
    await expect(conversation.getByText('from the local stub')).toBeVisible({ timeout: 20000 });
    await expect.poll(() => listFacts(window, ['session.reply.completed'])).toHaveLength(1);
    await expect(
      window.locator('.anvil-list-item-main', { hasText: 'Hello, world' }),
    ).toBeVisible();

    // Stop: the second reply is cut off mid-stream, and the partial text stays in the log.
    await send(window, 'Second prompt');
    await window.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect
      .poll(() => listFacts(window, ['session.reply.stopped']))
      .toEqual([expect.objectContaining({ partialText: expect.any(String) })]);
    const stopped = await listFacts(window, ['session.reply.stopped']);
    expect((stopped[0] as { partialText: string }).partialText.length).toBeGreaterThan(0);

    // Fork: the new session carries the parent's history up to the fork fact.
    const started = await listFacts(window, ['session.started']);
    const sessionId = (started[0] as { sessionId: string }).sessionId;
    const forked = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'sessions.fork',
      input: { sessionId },
    })) as { status: string; output: { newSessionId: string } };
    expect(forked.status).toBe('invoked');
    const forkHistory = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'sessions.getHistory',
      input: { sessionId: forked.output.newSessionId },
    })) as { status: string; output: { entries: { kind: string; prompt?: string }[] } };
    expect(forkHistory.output.entries.some((e) => e.prompt === 'Hello, world')).toBe(true);

    // Compact: the turns before the summary leave the history as one compacted entry.
    const compacted = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'context.compact',
      input: { sessionId },
    })) as { status: string; output: { replaced: number } };
    expect(compacted.output.replaced).toBeGreaterThan(0);
    const history = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'sessions.getHistory',
      input: { sessionId },
    })) as { status: string; output: { entries: { kind: string }[] } };
    expect(history.output.entries.some((entry) => entry.kind === 'compacted')).toBe(true);

    // Restart: the log is the whole conversation, so the session comes back unchanged.
    // The locators above belong to the first window; the new window gets its own.
    await app.close();
    app = await launchAnvil(home, '0');
    window = await app.firstWindow();
    await openSurface(window, 'Chat');
    const restored = window.getByRole('log', { name: 'Conversation', exact: true });
    await window.locator('.anvil-list-item-main', { hasText: 'Hello, world' }).click();
    await expect(restored.getByText('Hello, world', { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await expect(restored.getByText('Second prompt', { exact: true })).toBeVisible();
  } finally {
    await app.close();
    disposeHome(home);
  }
});
