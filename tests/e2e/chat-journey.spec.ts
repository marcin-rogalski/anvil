import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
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

interface LoggedFact {
  readonly id: string;
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

async function listFacts(window: Page, types: string[]): Promise<LoggedFact[]> {
  const listed = (await invoke(window, 'facts.list', { types })) as { facts: LoggedFact[] };
  return listed.facts;
}

// The provider reads its base URL from its settings; the journeys point it at the stub.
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

const replyTo = (prompt: string): string => `Echo of "${prompt}" from the local stub.`;

// Every text the streaming reply showed, so a test can tell a live stream from a replay.
async function recordStreamedTexts(window: Page): Promise<void> {
  await window.evaluate(() => {
    const seen: string[] = [];
    Reflect.set(window, 'streamedTexts', seen);
    new MutationObserver(() => {
      for (const reply of document.querySelectorAll('.cv-reply[data-state="streaming"]')) {
        seen.push(reply.textContent ?? '');
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}

const readStreamedTexts = (window: Page): Promise<string[]> =>
  window.evaluate(() => Reflect.get(window, 'streamedTexts') as string[]);

const readHistoryTokens = async (window: Page): Promise<number> =>
  Number(
    await window
      .locator('.cv-layers li', { hasText: 'History' })
      .locator('.cv-layer-tokens')
      .textContent(),
  );

const LONG_PROMPT = Array.from({ length: 40 }, (_, index) => `word${index}`).join(' ');

test('the chat journey streams a reply, stops one, forks, compacts and restarts', async () => {
  test.setTimeout(240_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  let app: ElectronApplication = await launchAnvil(home, '0');
  try {
    let window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    await expect(
      window.getByText('Ask anything to start a session', { exact: true }),
    ).toBeVisible();

    // One turn: the reply shows word by word while the stub speaks it, not all at once after.
    await recordStreamedTexts(window);
    await send(window, 'Hello, world');
    await expect(conversation.getByText(replyTo('Hello, world'), { exact: true })).toBeVisible({
      timeout: 20000,
    });
    const streamed = await readStreamedTexts(window);
    const full = replyTo('Hello, world');
    expect(
      streamed.some((text) => text !== '' && text.length < full.length && full.startsWith(text)),
    ).toBe(true);
    const sessionRow = window.getByRole('button', { name: 'Hello, world', exact: true });
    await expect(sessionRow).toBeVisible();
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0);
    // The meter follows the turn without the session being opened again.
    await expect.poll(() => readHistoryTokens(window)).toBeGreaterThan(0);

    // Stop: the running reply ends with the words spoken so far, on its own exchange.
    await send(window, LONG_PROMPT);
    await expect(conversation.locator('.cv-reply[data-state="streaming"]')).toContainText('Echo');
    await window.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(
      conversation.locator('.cv-reply-meta', { hasText: 'Stopped by you' }),
    ).toBeVisible();
    const prompts = await listFacts(window, ['session.prompt.submitted']);
    const longExchangeId = prompts.find((fact) => fact.payload.text === LONG_PROMPT)?.payload
      .exchangeId;
    const stopped = await listFacts(window, ['session.reply.stopped']);
    expect(stopped).toHaveLength(1);
    expect(stopped[0]?.payload.exchangeId).toBe(longExchangeId);
    const partial = String(stopped[0]?.payload.partialText);
    expect(partial).not.toBe('');
    expect(replyTo(LONG_PROMPT).startsWith(partial)).toBe(true);
    expect(partial.length).toBeLessThan(replyTo(LONG_PROMPT).length);
    const completed = await listFacts(window, ['session.reply.completed']);
    expect(completed.map((fact) => fact.payload.exchangeId)).not.toContain(longExchangeId);
    await expect(sessionRow).toBeVisible();
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0);

    // Fork at the first reply: the fork carries that turn and not the stopped one, and lists.
    const started = await listFacts(window, ['session.started']);
    const sessionId = String(started[0]?.payload.sessionId);
    const forked = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'sessions.fork',
      input: { sessionId, forkAtFactId: completed[0]?.id, newTitle: 'Forked road' },
    })) as { status: string; output: { newSessionId: string } };
    expect(forked.status).toBe('invoked');
    const forkHistory = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'sessions.getHistory',
      input: { sessionId: forked.output.newSessionId },
    })) as { output: { entries: { prompt?: string }[] } };
    expect(forkHistory.output.entries.map((entry) => entry.prompt)).toEqual(['Hello, world']);
    await expect(window.locator('.anvil-list-item-main', { hasText: 'Forked road' })).toBeVisible();

    // Compact: the summary replaces the turns, so the history the model is sent shrinks.
    const historyBefore = await readHistoryTokens(window);
    await window.getByRole('button', { name: 'Compact now', exact: true }).click();
    await expect.poll(() => readHistoryTokens(window)).toBeLessThan(historyBefore);
    const history = (await invoke(window, 'capabilities.invoke', {
      capabilityId: 'sessions.getHistory',
      input: { sessionId },
    })) as { output: { entries: { kind: string }[] } };
    expect(history.output.entries.map((entry) => entry.kind)).toEqual([
      'exchange',
      'exchange',
      'compacted',
    ]);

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
    await expect(restored.getByText(LONG_PROMPT, { exact: true })).toBeVisible();
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test('a session is renamed and archived from its row', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    await send(window, 'Groceries for the week');
    const row = window.locator('.anvil-list-item', { hasText: 'Groceries for the week' });
    await expect(row).toBeVisible({ timeout: 20000 });
    // The rename lands on a settled list, so the re-feed carries the new title and not a
    // turn still in flight.
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0, {
      timeout: 20000,
    });

    await row.hover();
    await row.getByRole('button', { name: 'Rename Groceries for the week', exact: true }).click();
    const title = window.getByRole('textbox', { name: 'New title', exact: true });
    await title.fill('Market list');
    await title.press('Enter');
    await expect(window.locator('.anvil-list-item-main', { hasText: 'Market list' })).toBeVisible({
      timeout: 15000,
    });

    const renamed = window.locator('.anvil-list-item', { hasText: 'Market list' });
    await renamed.hover();
    await renamed.getByRole('button', { name: 'Archive Market list', exact: true }).click();
    await expect(window.locator('.anvil-list-item', { hasText: 'Market list' })).toHaveCount(0, {
      timeout: 15000,
    });
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test('a turn cut off by quitting ends as interrupted after a restart', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  let app: ElectronApplication = await launchAnvil(home, '0');
  try {
    let window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    await send(window, LONG_PROMPT);
    await expect(window.locator('.cv-reply[data-state="streaming"]')).toBeVisible({
      timeout: 20000,
    });

    // The quit kills the run mid-reply: the log keeps the prompt with no terminal reply.
    await app.close();

    app = await launchAnvil(home, '0');
    window = await app.firstWindow();
    await openSurface(window, 'Chat');
    const row = window.locator('.anvil-list-item-main', { hasText: 'word0 word1' });
    await expect(row).toBeVisible({ timeout: 15000 });
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0);
    await row.click();
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    await expect(conversation.getByText('interrupted by quitting', { exact: true })).toBeVisible({
      timeout: 15000,
    });
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test('the session compacts itself when the plan no longer fits the window', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    // Spaces would stretch the stub's word-by-word echo into minutes; without them the
    // reply arrives at once yet still fills the window.
    const overflowingPrompt = 'x'.repeat(17000);
    await send(window, overflowingPrompt);
    await expect
      .poll(async () => (await listFacts(window, ['session.reply.completed'])).length, {
        timeout: 60_000,
      })
      .toBe(1);
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0, {
      timeout: 20_000,
    });

    // The turn in flight survives the compaction, so the model still answers its question.
    await send(window, 'Does it fit?');
    await expect(conversation.getByText(replyTo('Does it fit?'), { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      window.getByRole('button', { name: 'Context compacted · 1 turn summarised', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    const compacted = await listFacts(window, ['context.compacted']);
    expect(compacted).toHaveLength(1);
    expect(compacted[0]?.payload.replaced).toBe(1);
    // The summary is the one the model wrote, not the mechanical fold: the stub answers a
    // fixed line for a non-streaming completion, and that line is what the compaction kept.
    expect(compacted[0]?.payload.summary).toBe('The earlier turns are summarised.');

    // The turn the compaction kept survives into the next plan: the meter grows past the
    // post-compaction reading by the new turn. Without the kept turn in the plan it shrinks.
    await expect.poll(() => readHistoryTokens(window)).toBeLessThan(5000);
    const tokensAfterCompacting = await readHistoryTokens(window);
    await send(window, 'Now?');
    await expect(conversation.getByText(replyTo('Now?'), { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect
      .poll(async () => (await readHistoryTokens(window)) > tokensAfterCompacting, {
        timeout: 20_000,
      })
      .toBe(true);
    expect(await listFacts(window, ['context.compacted'])).toHaveLength(1);
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test('each finished turn links to its waterfall', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    const drawer = window.locator('aside[aria-label="Trace"]');

    // The completed turn's waterfall carries the turn: its prompt and its reply's outcome.
    await send(window, 'Hello, world');
    await expect(conversation.getByText(replyTo('Hello, world'), { exact: true })).toBeVisible({
      timeout: 20000,
    });
    await conversation.getByRole('button', { name: 'View trace', exact: true }).click();
    await expect(drawer).toBeVisible();
    await expect(
      drawer.locator('.anvil-trace-row-type', { hasText: 'session.prompt.submitted' }),
    ).toBeVisible();
    await expect(
      drawer.locator('.anvil-trace-row-type', { hasText: 'session.reply.completed' }),
    ).toBeVisible();
    await window.getByRole('button', { name: 'Close the trace', exact: true }).click();

    // The stopped turn links too: its waterfall ends with the stopped reply.
    await send(window, LONG_PROMPT);
    await expect(conversation.locator('.cv-reply[data-state="streaming"]')).toContainText('Echo');
    await window.getByRole('button', { name: 'Stop', exact: true }).click();
    const stoppedMeta = conversation.locator('.cv-reply-meta', { hasText: 'Stopped by you' });
    await expect(stoppedMeta).toBeVisible();
    await stoppedMeta.getByRole('button', { name: 'View trace', exact: true }).click();
    await expect(drawer).toBeVisible();
    await expect(
      drawer.locator('.anvil-trace-row-type', { hasText: 'session.reply.stopped' }),
    ).toBeVisible();
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test('Retry replays a failed turn as a new one', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });

    // A dead server fails the turn: the reply ends with the reason and a Retry.
    await stub.close();
    await send(window, 'Hello, world');
    await expect
      .poll(async () => (await listFacts(window, ['session.reply.failed'])).length, {
        timeout: 30_000,
      })
      .toBe(1);
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0, {
      timeout: 20_000,
    });
    const retry = conversation.getByRole('button', { name: 'Retry', exact: true });
    await expect(retry).toBeVisible();

    // Retry replays the prompt on a living server: a new exchange answers it.
    const revived = await startOmlxStub();
    await pointAtOmlxStub(window, revived);
    await retry.click();
    await expect(conversation.getByText(replyTo('Hello, world'), { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect
      .poll(async () => (await listFacts(window, ['session.reply.completed'])).length, {
        timeout: 30_000,
      })
      .toBe(1);
    // The failed turn stays in the log; the replay is a new exchange below it.
    const prompts = await listFacts(window, ['session.prompt.submitted']);
    expect(prompts.map((fact) => fact.payload.text)).toEqual(['Hello, world', 'Hello, world']);
    expect(prompts[1]?.payload.exchangeId).not.toBe(prompts[0]?.payload.exchangeId);
    await revived.close();
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test('a prompt sent while the session works queues, and the queue drains in order', async () => {
  test.setTimeout(180_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    const queue = window.getByRole('list', { name: 'Queued prompts', exact: true });

    // The stub speaks a word every 40ms, so a 200-word prompt keeps the session working
    // long enough to queue into while it speaks.
    const slowPrompt = Array.from({ length: 200 }, (_, index) => `word${index}`).join(' ');
    await send(window, slowPrompt);
    await expect(conversation.locator('.cv-reply[data-state="streaming"]')).toBeVisible({
      timeout: 20_000,
    });

    // A queued prompt can be removed before it ever runs.
    await send(window, 'Removed one');
    await expect(queue.locator('li')).toHaveCount(1);
    await queue.getByRole('button', { name: 'Remove the queued prompt', exact: true }).click();
    await expect(queue.locator('li')).toHaveCount(0);

    // Two more prompts wait while the turn still speaks.
    await send(window, 'Second question');
    await expect(queue.locator('li')).toHaveCount(1);
    await send(window, 'Third question');
    await expect(queue.locator('li')).toHaveCount(2);

    // The queue drains as the turns end: the second runs, then the third, in order.
    await expect(conversation.getByText(replyTo('Second question'), { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(conversation.getByText(replyTo('Third question'), { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(queue.locator('li')).toHaveCount(0);
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0, {
      timeout: 20_000,
    });

    // The removed prompt never ran: the log carries the three prompts that did.
    const prompts = await listFacts(window, ['session.prompt.submitted']);
    expect(prompts.map((fact) => fact.payload.text)).toEqual([
      slowPrompt,
      'Second question',
      'Third question',
    ]);
    const queued = await listFacts(window, ['session.prompt.queued']);
    expect(queued.map((fact) => fact.payload.text)).toEqual([
      'Removed one',
      'Second question',
      'Third question',
    ]);
    const unqueued = await listFacts(window, ['session.prompt.unqueued']);
    expect(unqueued).toHaveLength(3);
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test('the model picker picks a model and the plan compacts to its window', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    const picker = window.locator('.cv-model');
    // The picker opens on the first model the server lists.
    await expect(picker).toHaveText('stub-chat', { timeout: 20_000 });
    await picker.click();
    await window.getByRole('menuitemradio', { name: /stub-tiny/ }).click();
    await expect(picker).toHaveText('stub-tiny');

    // The prompt carries the pick, so the plan is measured against its 4096-token window:
    // the first turn fits it, the pair no longer does.
    await send(window, 'x'.repeat(9000));
    await expect
      .poll(async () => (await listFacts(window, ['session.reply.completed'])).length, {
        timeout: 60_000,
      })
      .toBe(1);
    await expect(window.getByRole('img', { name: 'Working', exact: true })).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(window.getByText('4,096', { exact: false })).toBeVisible({ timeout: 15_000 });

    await send(window, 'Does it fit?');
    await expect(conversation.getByText(replyTo('Does it fit?'), { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      window.getByRole('button', { name: 'Context compacted · 1 turn summarised', exact: true }),
    ).toBeVisible({ timeout: 15_000 });

    // An open session records the pick as a fact, and the panel follows it.
    await picker.click();
    await window.getByRole('menuitemradio', { name: /stub-chat/ }).click();
    await expect(window.getByText('8,192', { exact: false })).toBeVisible({ timeout: 20_000 });
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});

test('the reasoning streams beside the reply and folds to one row', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const thought = 'The model weighs the webhook against the log before answering.';
  const stub = await startOmlxStub({ thinking: thought });
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await pointAtOmlxStub(window, stub);
    await openSurface(window, 'Chat');
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });

    await send(window, 'What happened yesterday?');
    // The fold shows while the turn works, under its live label.
    await expect(conversation.locator('.cv-thinking-toggle')).toContainText('Thinking…', {
      timeout: 20_000,
    });
    await expect(
      conversation.getByText(replyTo('What happened yesterday?'), { exact: true }),
    ).toBeVisible({ timeout: 20_000 });

    // The finished turn keeps the fold: "Thought", opening to what was thought, and the
    // completed fact carries it, so the fold survives a restart.
    const fold = conversation.locator('.cv-thinking-toggle');
    await expect(fold).toContainText('Thought', { timeout: 20_000 });
    await fold.click();
    await expect(conversation.locator('.cv-thinking-text')).toHaveText(thought);
    const completed = await listFacts(window, ['session.reply.completed']);
    expect(completed[0]?.payload.thinking).toBe(thought);
  } finally {
    await app.close();
    await stub.close();
    disposeHome(home);
  }
});
