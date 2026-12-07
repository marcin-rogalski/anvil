import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './chatHarness';
import { openSettingsSection } from './settings';

test('the extensions list switches extensions on and off, and carries no Configure', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await openSettingsSection(window, 'Extensions');
    const chatRow = window.locator('.anvil-expandable-row').filter({ hasText: 'anvil.chat' });
    const chatSwitch = chatRow.locator('button[role="switch"]');

    await expect(chatSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(window.getByRole('tab', { name: 'Chat', exact: true })).toBeVisible();

    // Switching off pulls the extension's surface out of the strip; switching on returns it.
    await chatSwitch.click();
    await expect(chatSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(window.getByRole('tab', { name: 'Chat', exact: true })).toBeHidden();
    await chatSwitch.click();
    await expect(chatSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(window.getByRole('tab', { name: 'Chat', exact: true })).toBeVisible();

    // Contributed settings sections replaced the Configure button.
    await expect(window.getByRole('button', { name: 'Configure' })).toHaveCount(0);

    // Revoke takes the approval away; approving brings the extension back.
    await chatRow.getByRole('button', { name: 'Revoke' }).click();
    await expect(chatRow).toContainText('pending');
    await chatRow.getByRole('button', { name: 'Approve' }).click();
    await expect(chatRow.getByRole('button', { name: 'Revoke' })).toBeVisible();
  } finally {
    await app.close();
    disposeHome(home);
  }
});
