import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, _electron as electron } from '@playwright/test';
import { openInspectorView } from './inspector';

test('the log explorer shows real facts from the live log', async () => {
  // The first-party root is the repository's own extensions/, so discovery finds,
  // approves and loads log-explorer exactly as a real startup would.
  const repoExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));
  const home = mkdtempSync(join(tmpdir(), 'anvil-e2e-'));
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: join(home, 'anvil.db'),
      ANVIL_FIRST_PARTY_EXTENSIONS: repoExtensions,
      ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
      ANVIL_WEBHOOK_PORT: '0',
    },
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible();
    await openInspectorView(window, 'Log explorer');
    // A fresh log is never empty: every first-party extension approves at startup, and
    // each approval is a fact the explorer's first job is to show.
    await expect(window.getByText('extension.approved', { exact: true }).first()).toBeVisible();
  } finally {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  }
});
