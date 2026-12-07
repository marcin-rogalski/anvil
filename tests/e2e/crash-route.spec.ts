import { expect, test } from '@playwright/test';
import { disposeHome, freePort, launchAnvil, makeHome } from './appHarness';

// A real renderer crash cannot be provoked from inside the page, so this walks the route
// the main process lands on after one: the error state, and its Reload reopening the shell.
test('the crashed route shows an error state whose Reload reopens the shell', async () => {
  test.setTimeout(120_000);
  const home = makeHome();
  const port = await freePort();
  const app = await launchAnvil(home, String(port));
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible({
      timeout: 15000,
    });

    // The same navigation main performs after a crash: a fresh load carrying the hash.
    await window.goto(`${window.url().split('#')[0]}#crashed`);
    const alert = window.getByRole('alert');
    await expect(alert).toContainText('The view crashed', { timeout: 10000 });
    await expect(alert).toContainText('kept running');

    await window.getByRole('button', { name: 'Reload', exact: true }).click();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible({
      timeout: 15000,
    });
  } finally {
    await app.close();
    disposeHome(home);
  }
});
