import { expect, type Page, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';

const SETTINGS_TAB_ID = 'settings';

const listSurfaceIds = async (window: Page): Promise<string[]> => {
  const strip = window.getByRole('tablist', { name: 'Surfaces', exact: true });
  // The gear draws before the extension listing arrives; the surfaces follow it.
  await expect
    .poll(() => strip.getByRole('tab').count(), { timeout: 15000 })
    .toBeGreaterThanOrEqual(3);
  const ids = await strip
    .getByRole('tab')
    .evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute('data-tab-id') ?? ''));
  return ids.filter((id) => id !== SETTINGS_TAB_ID);
};

test('a surface dragged along the strip keeps its place after a restart', async () => {
  const home = makeHome();
  try {
    const first = await launchAnvil(home, '0');
    let reordered: string[];
    try {
      const window = await first.firstWindow();
      const before = await listSurfaceIds(window);
      expect(before.length).toBeGreaterThanOrEqual(2);
      const [moved, target] = before as [string, string];
      const strip = window.getByRole('tablist', { name: 'Surfaces', exact: true });
      const targetTab = strip.locator(`[data-tab-id="${target}"]`);
      const box = await targetTab.boundingBox();
      await strip.locator(`[data-tab-id="${moved}"]`).dragTo(targetTab, {
        // The right half's middle: the pill's rounded corners belong to the strip.
        targetPosition: { x: (box?.width ?? 0) * 0.75, y: (box?.height ?? 0) / 2 },
      });
      reordered = [target, moved, ...before.slice(2)];
      await expect.poll(() => listSurfaceIds(window)).toEqual(reordered);
    } finally {
      await first.close();
    }

    const second = await launchAnvil(home, '0');
    try {
      const window = await second.firstWindow();
      await expect.poll(() => listSurfaceIds(window)).toEqual(reordered);
    } finally {
      await second.close();
    }
  } finally {
    disposeHome(home);
  }
});
