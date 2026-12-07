import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './chatHarness';

test('the frame lands on the first surface and keeps the engine in the inspector', async () => {
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    const strip = window.getByRole('tablist', { name: 'Surfaces', exact: true });
    const chat = strip.getByRole('tab', { name: 'Chat', exact: true });
    const settings = strip.getByRole('tab', { name: 'Settings', exact: true });
    const composer = window.getByPlaceholder('Write a message…');

    // Chat is the only workspace surface and declares no sidebar, so no gutter renders.
    await expect(chat).toHaveAttribute('aria-selected', 'true', { timeout: 15000 });
    await expect(composer).toBeVisible();
    await expect(strip.getByRole('tab')).toHaveCount(2);
    await expect(window.locator('.shell-sidebar')).toHaveCount(0);

    // Engine views never reach the strip, and the footer carries no navigation.
    for (const engineView of ['Log explorer', 'Approvals', 'Flow designer']) {
      await expect(strip.getByRole('tab', { name: engineView, exact: true })).toHaveCount(0);
    }
    const footer = window.getByRole('contentinfo');
    await expect(footer.getByRole('button')).toHaveCount(0);
    await expect(footer.getByRole('link')).toHaveCount(0);

    // ⌘, and ⌘1 swap the content between settings and the surface.
    await window.keyboard.press('Meta+Comma');
    await expect(settings).toHaveAttribute('aria-selected', 'true');
    await expect(window.locator('table[aria-label="Flows"]')).toBeVisible();
    await expect(composer).toBeHidden();
    await window.keyboard.press('Meta+Digit1');
    await expect(chat).toHaveAttribute('aria-selected', 'true');
    await expect(composer).toBeVisible();

    // ⌥⌘I opens the drawer that holds the engine; Escape inside it closes it.
    const inspector = window.getByRole('complementary', { name: 'Inspector', exact: true });
    await expect(inspector).toBeHidden();
    await window.keyboard.press('Meta+Alt+KeyI');
    const inspectorTabs = inspector.getByRole('tablist', { name: 'Inspector views', exact: true });
    for (const view of ['Log explorer', 'Approvals', 'Flow designer', 'Extensions']) {
      await expect(inspectorTabs.getByRole('tab', { name: view, exact: true })).toBeVisible();
    }
    await inspectorTabs.getByRole('tab', { name: 'Approvals', exact: true }).click();
    await expect(inspector.getByText('No pending approvals', { exact: true })).toBeVisible();
    await window.keyboard.press('Escape');
    await expect(inspector).toBeHidden();
  } finally {
    await app.close();
    disposeHome(home);
  }
});
