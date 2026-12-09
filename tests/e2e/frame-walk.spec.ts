import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';

test('the frame lands on the flow designer, swaps the settings sidebar and keeps the engine in the inspector', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    const strip = window.getByRole('tablist', { name: 'Surfaces', exact: true });
    const settings = strip.getByRole('tab', { name: 'Settings', exact: true });

    // The flow designer leads the strip, so the window opens on it; the chat follows.
    const designer = strip.getByRole('tab', { name: 'Flow designer', exact: true });
    await expect(settings).toBeVisible({ timeout: 15000 });
    await expect(strip.getByRole('tab')).toHaveCount(3);
    await expect(strip.getByRole('tab', { name: 'Chat', exact: true })).toBeVisible();
    await expect(designer).toHaveAttribute('aria-selected', 'true');
    await expect(designer.locator('svg[data-icon="flow"]')).toBeVisible();
    await expect(
      window.getByRole('complementary', { name: 'Flow list', exact: true }),
    ).toBeVisible();
    await expect
      .poll(() =>
        window.evaluate(() => {
          let worst = 0;
          for (const el of document.querySelectorAll('.dl-sidebar, .dl-side-panel-body')) {
            worst = Math.max(worst, el.scrollWidth - el.clientWidth);
          }
          return worst;
        }),
      )
      .toBe(0);
    // Engine views never reach the strip, and the footer carries no navigation.
    for (const engineView of ['Log explorer', 'Approvals']) {
      await expect(strip.getByRole('tab', { name: engineView, exact: true })).toHaveCount(0);
    }
    const footer = window.getByRole('contentinfo');
    await expect(footer.getByRole('button')).toHaveCount(0);
    await expect(footer.getByRole('link')).toHaveCount(0);

    // ⌘, swaps the settings sidebar in; its sections move between headings, and the
    // Settings tab clicked again leaves settings.
    const settingsSidebar = window.getByRole('complementary', {
      name: 'Settings sidebar',
      exact: true,
    });
    await window.keyboard.press('Meta+Comma');
    await expect(settings).toHaveAttribute('aria-selected', 'true');
    await expect(settingsSidebar).toHaveCount(1);
    await expect(
      window.getByRole('heading', { level: 1, name: 'General', exact: true }),
    ).toBeVisible();
    await settingsSidebar.getByRole('button', { name: 'Extensions', exact: true }).click();
    await expect(
      settingsSidebar.getByRole('button', { name: 'Extensions', exact: true }),
    ).toHaveAttribute('aria-current', 'true');
    await expect(
      window.getByRole('heading', { level: 1, name: 'Extensions', exact: true }),
    ).toBeVisible();
    await settings.click();
    await expect(settings).not.toHaveAttribute('aria-selected', 'true');
    await expect(designer).toHaveAttribute('aria-selected', 'true');
    await expect(settingsSidebar).toHaveCount(0);

    // ⌥⌘I opens the drawer that holds the engine; Escape inside it closes it.
    const inspector = window.getByRole('complementary', { name: 'Inspector', exact: true });
    await expect(inspector).toBeHidden();
    await window.keyboard.press('Meta+Alt+KeyI');
    const inspectorTabs = inspector.getByRole('tablist', { name: 'Inspector views', exact: true });
    for (const view of ['Log explorer', 'Approvals', 'Extensions']) {
      await expect(inspectorTabs.getByRole('tab', { name: view, exact: true })).toBeVisible();
    }
    await expect(
      inspectorTabs.getByRole('tab', { name: 'Flow designer', exact: true }),
    ).toHaveCount(0);
    await inspectorTabs.getByRole('tab', { name: 'Approvals', exact: true }).click();
    await expect(inspector.getByText('No pending approvals', { exact: true })).toBeVisible();
    // The tabs are one Tab stop: arrows move the selection, and the panel follows it.
    await window.keyboard.press('ArrowLeft');
    const logTab = inspectorTabs.getByRole('tab', { name: 'Log explorer', exact: true });
    await expect(logTab).toBeFocused();
    await expect(
      inspector.getByRole('tabpanel', { name: 'Log explorer', exact: true }),
    ).toBeVisible();
    await window.keyboard.press('Escape');
    await expect(inspector).toBeHidden();
  } finally {
    await app.close();
    disposeHome(home);
  }
});
