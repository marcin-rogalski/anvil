import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { openSettingsSection } from './settings';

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

const dropExtension = (root: string): void => {
  const directory = join(root, 'demo');
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'anvil.extension.json'), MANIFEST);
  writeFileSync(join(directory, 'index.js'), MODULE);
};

test('a dropped-in extension is approved through the UI and becomes active', async () => {
  const home = mkdtempSync(join(tmpdir(), 'anvil-e2e-'));
  const externalRoot = join(home, 'extensions-external');
  mkdirSync(externalRoot, { recursive: true });
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: join(home, 'anvil.db'),
      ANVIL_FIRST_PARTY_EXTENSIONS: join(home, 'extensions-first'),
      ANVIL_EXTERNAL_EXTENSIONS: externalRoot,
      ANVIL_WEBHOOK_PORT: '0',
    },
  });
  try {
    const window = await app.firstWindow();
    await openSettingsSection(window, 'Extensions');
    await expect(window.getByText('No extensions installed', { exact: true })).toBeVisible();

    // The drop happens while the section is open: leaving it and coming back is how a
    // human notices it, because the section reads the list when it opens.
    dropExtension(externalRoot);
    await openSettingsSection(window, 'General');
    await openSettingsSection(window, 'Extensions');
    const row = window.locator('.anvil-expandable-row').filter({ hasText: 'demo.extension' });
    await expect(row.getByText('pending', { exact: true })).toBeVisible({ timeout: 10000 });
    // The provenance line stays collapsed until the row is opened.
    await expect(row.getByText('Version 1.0.0. Dropped in.', { exact: true })).toBeHidden();
    await row.getByRole('button', { name: 'demo.extension', exact: true }).click();
    await expect(row.getByText('Version 1.0.0. Dropped in.', { exact: true })).toBeVisible();

    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    // Active means loaded: the module imported at runtime and its capability registered.
    await expect(row.getByText('active', { exact: true })).toBeVisible({ timeout: 15000 });

    // Configure opens the extension's own page; revoking there returns to the list,
    // where the extension asks for approval again.
    await row.getByRole('button', { name: 'Configure', exact: true }).click();
    await expect(
      window.getByRole('heading', { level: 1, name: 'demo.extension', exact: true }),
    ).toBeVisible();
    await window.getByRole('button', { name: 'Revoke demo.extension', exact: true }).click();
    await expect(
      window.getByRole('heading', { level: 1, name: 'Extensions', exact: true }),
    ).toBeVisible();
    await expect(row.getByText('pending', { exact: true })).toBeVisible({ timeout: 10000 });
  } finally {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  }
});
