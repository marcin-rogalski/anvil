import { expect, test } from '@playwright/test';
import { disposeHome, freePort, launchAnvil, makeHome } from './appHarness';
import { openInspectorView } from './inspector';

test('a webhook posts a note into the thread and the log shows the fact', async () => {
  // Launch plus an HTTP round trip: the 30s default cannot hold them.
  test.setTimeout(180_000);
  const home = makeHome();
  const port = await freePort();
  const app = await launchAnvil(home, String(port));
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible({
      timeout: 15000,
    });

    const response = await fetch(`http://127.0.0.1:${port}/hooks/sensor-note`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'sensor fired', threadId: 'notes' }),
    });
    expect(response.status).toBe(202);

    // The note is a fact in the log, and its payload survives into the details.
    await openInspectorView(window, 'Log explorer');
    await window.getByLabel('Type', { exact: true }).fill('sensor.note');
    const row = window.getByRole('row', { name: /sensor\.note/ });
    await expect(row).toBeVisible({ timeout: 10000 });
    await row.click();
    const dialog = window.getByRole('dialog');
    await expect(dialog).toContainText('sensor fired');
    await expect(dialog).toContainText('"threadId": "notes"');
  } finally {
    await app.close();
    disposeHome(home);
  }
});
