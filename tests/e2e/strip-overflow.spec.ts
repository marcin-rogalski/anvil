import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './chatHarness';

const SURFACE_COUNT = 14;

// A first-party root holding one extension whose manifest contributes more workspace
// surfaces than a narrow window's strip can show.
const writeCrowdedRoot = (root: string): void => {
  const directory = join(root, 'crowd');
  mkdirSync(directory, { recursive: true });
  const views = Array.from({ length: SURFACE_COUNT }, (_, index) => ({
    id: `crowd.surface${index + 1}`,
    title: `Crowded surface ${index + 1}`,
    order: index + 1,
  }));
  writeFileSync(
    join(directory, 'anvil.extension.json'),
    JSON.stringify({
      id: 'crowd.views',
      version: '1.0.0',
      api: '^1',
      contributions: { capabilities: [], views },
    }),
  );
  writeFileSync(
    join(directory, 'index.js'),
    `import { defineExtension } from '@anvil/sdk';
export default defineExtension({ id: 'crowd.views', version: '1.0.0', api: '^1', capabilities: [] });
`,
  );
};

test('the strip scrolls past its overflow with the gear pinned, and a surface without a sidebar has no gutter', async () => {
  const home = makeHome();
  const firstParty = join(home, 'first-party');
  writeCrowdedRoot(firstParty);
  const app = await launchAnvil(home, '0', firstParty);
  try {
    const window = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(760, 600));
    const strip = window.getByRole('tablist', { name: 'Surfaces', exact: true });
    const gear = strip.getByRole('tab', { name: 'Settings', exact: true });
    await expect(strip.getByRole('tab')).toHaveCount(SURFACE_COUNT + 1, { timeout: 15000 });

    // A crowd surface declares no sidebar, so its content spans the frame with no gutter.
    const body = window.locator('.shell-body');
    await expect(body).toHaveAttribute('data-sidebar', 'none');
    const bodyWidth = (await body.boundingBox())?.width ?? 0;
    const contentWidth = (await window.locator('.shell-content').boundingBox())?.width ?? 0;
    expect(contentWidth).toBeGreaterThan(bodyWidth - 40);

    const scroller = window.locator('.anvil-surface-tabs-scroll');
    await expect
      .poll(() => scroller.evaluate((element) => element.scrollWidth > element.clientWidth))
      .toBe(true);
    const gearBefore = await gear.boundingBox();

    await scroller.hover();
    await window.mouse.wheel(4000, 0);
    const last = strip.getByRole('tab', { name: `Crowded surface ${SURFACE_COUNT}`, exact: true });
    await expect(last).toBeInViewport();
    const gearAfter = await gear.boundingBox();
    expect(gearAfter).toEqual(gearBefore);
    const viewportWidth = await window.evaluate(() => document.documentElement.clientWidth);
    expect(
      (gearAfter?.x ?? Number.POSITIVE_INFINITY) + (gearAfter?.width ?? 0),
    ).toBeLessThanOrEqual(viewportWidth);

    await gear.click();
    await expect(gear).toHaveAttribute('aria-selected', 'true');
  } finally {
    await app.close();
    disposeHome(home);
  }
});
