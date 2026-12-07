import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './chatHarness';

test('the frame lands on the first surface, swaps its sidebar and keeps the engine in the inspector', async () => {
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    const strip = window.getByRole('tablist', { name: 'Surfaces', exact: true });
    const chat = strip.getByRole('tab', { name: 'Chat', exact: true });
    const settings = strip.getByRole('tab', { name: 'Settings', exact: true });
    const composer = window.getByPlaceholder('Write a message…');

    // Chat is the only workspace surface; its sidebar lists the threads.
    const chatSidebar = window.getByRole('complementary', { name: 'Chat sidebar', exact: true });
    await expect(chat).toHaveAttribute('aria-selected', 'true', { timeout: 15000 });
    await expect(composer).toBeVisible();
    await expect(strip.getByRole('tab')).toHaveCount(2);
    await expect(chatSidebar.getByRole('region', { name: 'Threads', exact: true })).toBeVisible();
    // A fresh log opens on the empty default thread; New thread starts another.
    await expect(chatSidebar.locator('[aria-current="true"]')).toHaveText('Untitled thread');
    await chatSidebar.getByRole('button', { name: 'New thread', exact: true }).click();
    await expect(chatSidebar.locator('[aria-current="true"]')).toHaveText('Untitled thread');

    // Engine views never reach the strip, and the footer carries no navigation.
    for (const engineView of ['Log explorer', 'Approvals', 'Flow designer']) {
      await expect(strip.getByRole('tab', { name: engineView, exact: true })).toHaveCount(0);
    }
    const footer = window.getByRole('contentinfo');
    await expect(footer.getByRole('button')).toHaveCount(0);
    await expect(footer.getByRole('link')).toHaveCount(0);

    // ⌘, and ⌘1 swap sidebar and content together; settings has no sidebar and no gutter.
    const sidebarWidth = (await chatSidebar.boundingBox())?.width ?? 0;
    const chatContentX = (await window.locator('.shell-content').boundingBox())?.x ?? 0;
    await window.keyboard.press('Meta+Comma');
    await expect(settings).toHaveAttribute('aria-selected', 'true');
    await expect(window.locator('table[aria-label="Flows"]')).toBeVisible();
    await expect(composer).toBeHidden();
    await expect(chatSidebar).toHaveCount(0);
    await expect(window.locator('.shell-body')).toHaveAttribute('data-sidebar', 'none');
    const settingsContentX = (await window.locator('.shell-content').boundingBox())?.x ?? 0;
    expect(sidebarWidth).toBeGreaterThan(0);
    // The frame keeps its own padding, so the content takes most of the sidebar's place.
    expect(settingsContentX).toBeLessThan(chatContentX - sidebarWidth / 2);
    await window.keyboard.press('Meta+Digit1');
    await expect(chat).toHaveAttribute('aria-selected', 'true');
    await expect(composer).toBeVisible();
    await expect(chatSidebar).toBeVisible();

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
