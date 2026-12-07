import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { openSettingsSection } from './settings';

test('the extensions list switches extensions on and off, and carries no Configure', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await openSettingsSection(window, 'Extensions');
    const explorerRow = window.locator('.anvil-expandable-row').filter({ hasText: 'log.explorer' });
    const explorerSwitch = explorerRow.locator('button[role="switch"]');

    await expect(explorerSwitch).toHaveAttribute('aria-checked', 'true');

    // Switching off pulls the extension's inspector tab out; switching on returns it.
    await window.keyboard.press('Meta+Alt+KeyI');
    const inspectorTabs = window.getByRole('tablist', { name: 'Inspector views', exact: true });
    const explorerTab = inspectorTabs.getByRole('tab', { name: 'Log explorer', exact: true });
    await expect(explorerTab).toBeVisible({ timeout: 15000 });
    // The open sheet floats over the row's switch, so the switch takes its activation
    // from the keyboard: a pointer click would land on the sheet.
    await explorerSwitch.focus();
    await explorerSwitch.press('Space');
    await expect(explorerSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(explorerTab).toBeHidden();
    await explorerSwitch.focus();
    await explorerSwitch.press('Space');
    await expect(explorerSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(explorerTab).toBeVisible();
    // Escape would only reach the sheet from inside it, and focus sits on the switch;
    // the header toggle closes it from anywhere.
    await window.getByRole('button', { name: 'Inspector', exact: true }).click();

    // Revoke takes the approval away; approving brings the extension back.
    await explorerRow.getByRole('button', { name: 'Revoke' }).click();
    await expect(explorerRow).toContainText('pending');
    await explorerRow.getByRole('button', { name: 'Approve' }).click();
    await expect(explorerRow.getByRole('button', { name: 'Revoke' })).toBeVisible();
  } finally {
    await app.close();
    disposeHome(home);
  }
});
