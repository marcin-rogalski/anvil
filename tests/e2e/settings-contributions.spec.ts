import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { openSettingsSection } from './settings';

test('the settings sidebar lists the sections extensions contribute and renders them', async () => {
  // Startup and a settings round trip: the 30s default cannot hold them under load.
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await openSettingsSection(window, 'General');
    const sidebar = window.getByRole('complementary', { name: 'Settings sidebar', exact: true });
    await expect(sidebar.getByRole('button', { name: 'Approvals', exact: true })).toBeVisible({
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
      'Model provider',
      'MCP servers',
      'Web search',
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

    // The provider's setting renders under its contributed section; the form shows saved
    // values, and none is stored yet, so the field is there but empty.
    await openSettingsSection(window, 'Model provider');
    await expect(window.getByRole('textbox', { name: 'Base Url', exact: true })).toBeVisible();

    // The MCP client's own settings component renders under its contributed section, and
    // no server is registered yet, so the panel holds its empty state.
    await openSettingsSection(window, 'MCP servers');
    await expect(window.getByText('No MCP servers', { exact: true })).toBeVisible();
    await expect(
      window.getByRole('button', { name: 'Check connections', exact: true }),
    ).toBeVisible();
    await expect(window.getByRole('button', { name: 'Add server', exact: true })).toBeVisible();

    // The websearch extension's stack setting renders under its contributed section, the
    // generic schema form the settingsSchema draws.
    await openSettingsSection(window, 'Web search');
    await expect(window.getByRole('textbox', { name: 'Base Url', exact: true })).toBeVisible();
  } finally {
    await app.close();
    disposeHome(home);
  }
});
