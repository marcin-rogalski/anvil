import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './chatHarness';
import { openSettingsSection } from './settings';

test('the settings sidebar lists the sections extensions contribute and renders them', async () => {
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await openSettingsSection(window, 'General');
    const sidebar = window.getByRole('complementary', { name: 'Settings sidebar', exact: true });
    await expect(sidebar.getByRole('button', { name: 'Model provider', exact: true })).toBeVisible({
      timeout: 15000,
    });
    // App sections first, then the contributed ones in the order their authors set.
    const labels = await sidebar.getByRole('button').allTextContents();
    expect(labels).toEqual([
      'General',
      'Appearance',
      'Listener and MCP',
      'Extensions',
      'Approvals',
      'Context',
      'Model provider',
    ]);
    // One divider separates the app sections from the contributed ones.
    await expect(sidebar.locator('.anvil-sidebar-divider')).toHaveCount(1);
    // The settings button draws the icon the extension declares, the same one the
    // inspector tab draws (inspector-sheet.spec holds the other half of this).
    await expect(
      sidebar
        .getByRole('button', { name: 'Approvals', exact: true })
        .locator('[data-icon="shield"]'),
    ).toHaveCount(1);

    // The approvals extension's own settings render under its contributed section.
    await openSettingsSection(window, 'Approvals');
    const toggle = window.getByRole('switch', {
      name: 'Show a prompt in the window',
      exact: true,
    });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();

    // Extensions without bundled settings code get the schema form for their schema.
    await openSettingsSection(window, 'Model provider');
    await expect(window.getByLabel('Base url')).toBeVisible();

    await openSettingsSection(window, 'Context');
    await expect(window.getByLabel('Reserved Tokens')).toBeVisible();
  } finally {
    await app.close();
    disposeHome(home);
  }
});
