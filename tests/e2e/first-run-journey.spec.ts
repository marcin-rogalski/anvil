import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { startOmlxStub } from './omlxStubServer';
import { openSettingsSection } from './settings';
import { openSurface } from './surface';

const MANIFEST = JSON.stringify({
  id: 'demo.extension',
  version: '1.0.0',
  api: '^1',
  contributions: {
    capabilities: ['demo.echo'],
  },
});

const MODULE = `import { defineCapability, defineExtension, z } from '@anvil/sdk';

const echo = defineCapability({
  id: 'demo.echo',
  description: 'Echoes its input.',
  input: z.object({ text: z.string() }),
  output: z.object({ text: z.string() }),
  run: (input) => input,
});

export default defineExtension({
  id: 'demo.extension',
  version: '1.0.0',
  api: '^1',
  capabilities: [echo],
});
`;

// The install happens before the first launch: the Extensions section reads the list when
// it opens, so a person who dropped the extension in sees it waiting there on first look.
const installExtension = (externalRoot: string): void => {
  const directory = join(externalRoot, 'demo');
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'anvil.extension.json'), MANIFEST);
  writeFileSync(join(directory, 'index.js'), MODULE);
};

test('a fresh profile approves a dropped extension, configures the provider, and the first message answers', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const externalRoot = join(home, 'extensions-external');
  mkdirSync(externalRoot, { recursive: true });
  installExtension(externalRoot);
  const stub = await startOmlxStub();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();

    // The shipped extensions need no approval: a first-party root approves itself.
    await openSettingsSection(window, 'Extensions');
    const shipped = window.locator('.anvil-expandable-row').filter({ hasText: 'anvil.chat-ui' });
    await expect(shipped.getByText('active', { exact: true })).toBeVisible({ timeout: 15_000 });

    // The dropped one waits for the person's approval, and becomes active once given.
    const row = window.locator('.anvil-expandable-row').filter({ hasText: 'demo.extension' });
    await expect(row.getByText('pending', { exact: true })).toBeVisible({ timeout: 15_000 });
    await row.getByRole('button', { name: 'demo.extension', exact: true }).click();
    await expect(row.getByText('Version 1.0.0. Dropped in.', { exact: true })).toBeVisible();
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(row.getByText('active', { exact: true })).toBeVisible({ timeout: 15_000 });

    // The provider points at the stub through its own settings form. The form leaves no
    // marker on save, so the stored value showing when the section is opened again is
    // what proves the save landed.
    await openSettingsSection(window, 'Model provider');
    const baseUrl = window.getByRole('textbox', { name: 'Base Url', exact: true });
    await baseUrl.fill(stub.baseUrl);
    await window.getByRole('button', { name: 'Save', exact: true }).click();
    await openSettingsSection(window, 'General');
    await openSettingsSection(window, 'Model provider');
    await expect(baseUrl).toHaveValue(stub.baseUrl);

    // The first message: the picker lists the stub's models, so the turn runs on the
    // configured provider, and the reply is the stub's echo of the prompt.
    await openSurface(window, 'Chat');
    await expect(
      window.getByText('Ask anything to start a session', { exact: true }),
    ).toBeVisible();
    await expect(window.locator('.cv-model')).toHaveText('stub-chat', { timeout: 20_000 });
    const prompt = window.getByRole('textbox', { name: 'Prompt', exact: true });
    await prompt.fill('Hello Anvil.');
    await prompt.press('Enter');
    await expect(prompt).toHaveValue('');

    const sessions = window.getByRole('complementary', { name: 'Sessions', exact: true });
    await expect(sessions.getByRole('button', { name: 'Hello Anvil.', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    const conversation = window.getByRole('log', { name: 'Conversation', exact: true });
    await expect(
      conversation
        .getByText('Echo of "Hello Anvil." from the local stub.', { exact: true })
        .first(),
    ).toBeVisible({ timeout: 20_000 });
  } finally {
    await stub.close();
    await app.close();
    disposeHome(home);
  }
});
