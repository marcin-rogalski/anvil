import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { openInspectorView } from './inspector';

test('the inspector sheet slides in, and reduced motion skips the slide', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      await openInspectorView(window, 'Log explorer');
      const sheet = window.getByRole('complementary', { name: 'Inspector', exact: true });
      // Mid-swipe the sheet waits off-screen to the right; that wait must not give the
      // document a horizontal scroll, or focusing it pans the whole frame sideways.
      const overflow = await window.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(overflow.scroll).toBeLessThanOrEqual(overflow.client);
      await expect(sheet).toHaveCSS('animation-name', 'anvil-drawer-slide-in');

      // Closing swipes out before the sheet leaves the frame.
      await window.getByRole('button', { name: 'Close the inspector', exact: true }).click();
      await expect(sheet).toHaveCSS('animation-name', 'anvil-drawer-slide-out');
      await expect(sheet).toHaveCount(0);

      await window.emulateMedia({ reducedMotion: 'reduce' });
      await openInspectorView(window, 'Log explorer');
      await expect(sheet).toHaveCSS('animation-name', 'none');
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('the sheet stands a little past the content, with the footer still below it', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      await openInspectorView(window, 'Log explorer');
      const sheet = await window
        .getByRole('complementary', { name: 'Inspector', exact: true })
        .boundingBox();
      const content = await window.locator('.shell-content').boundingBox();
      const footer = await window.getByRole('contentinfo').boundingBox();
      if (sheet === null || content === null || footer === null) throw new Error('no layout');
      expect(sheet.y).toBeLessThan(content.y);
      expect(sheet.y + sheet.height).toBeGreaterThan(content.y + content.height);
      expect(sheet.x + sheet.width).toBeGreaterThan(content.x + content.width);
      expect(sheet.y + sheet.height).toBeLessThan(footer.y + footer.height / 2);
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('the sheet resizes by dragging its inner edge, and stops short of the whole frame', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      await openInspectorView(window, 'Log explorer');
      const sheet = window.getByRole('complementary', { name: 'Inspector', exact: true });
      const dragHandle = async (targetX: number) => {
        const handle = await sheet
          .getByRole('separator', { name: 'Resize the inspector', exact: true })
          .boundingBox();
        const box = await sheet.boundingBox();
        if (handle === null || box === null) throw new Error('the sheet or its handle has no box');
        await window.mouse.move(handle.x + handle.width / 2, box.y + 40);
        await window.mouse.down();
        await window.mouse.move(targetX, box.y + 40, { steps: 8 });
        await window.mouse.up();
      };
      const before = await sheet.boundingBox();
      const handle = await sheet
        .getByRole('separator', { name: 'Resize the inspector', exact: true })
        .boundingBox();
      if (before === null || handle === null) throw new Error('the sheet or its handle has no box');
      await dragHandle(handle.x - 200);
      const after = await sheet.boundingBox();
      expect(before !== null && after !== null && after.width - before.width > 100).toBe(true);

      await dragHandle(40);
      const capped = await sheet.boundingBox();
      const body = await window.locator('.shell-body').boundingBox();
      expect(capped !== null && body !== null && capped.width < body.width * 0.8).toBe(true);
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('no inspector view scrolls horizontally at the minimum width', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      await openInspectorView(window, 'Log explorer');
      const sheet = window.getByRole('complementary', { name: 'Inspector', exact: true });
      await sheet.getByRole('separator', { name: 'Resize the inspector', exact: true }).focus();
      for (let press = 0; press < 6; press += 1) {
        await window.keyboard.press('ArrowRight');
      }
      const floor = await sheet.boundingBox();
      expect(floor !== null && Math.round(floor.width) === 440).toBe(true);

      for (const view of ['Log explorer', 'Approvals']) {
        await openInspectorView(window, view);
        const overflow = await window.evaluate(() => {
          const body = document.querySelector('.anvil-drawer-body');
          return body === null ? -1 : body.scrollWidth - body.clientWidth;
        });
        expect(overflow, `${view} scrolls horizontally at the floor`).toBeLessThanOrEqual(0);
      }
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('every inspector view tab carries the icon its extension declares', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      await openInspectorView(window, 'Log explorer');
      const sheet = window.getByRole('complementary', { name: 'Inspector', exact: true });
      const declared: ReadonlyArray<readonly [string, string]> = [
        ['Log explorer', 'log'],
        ['Approvals', 'shield'],
      ];
      for (const [title, icon] of declared) {
        await expect(
          sheet.getByRole('tab', { name: title, exact: true }).locator(`svg[data-icon="${icon}"]`),
        ).toBeVisible();
      }
      await expect(
        sheet.getByRole('tab', { name: 'Extensions', exact: true }).locator('svg'),
      ).toHaveCount(0);
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('the frame blurs and dims while the sheet is open, all but the title bar', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      const footer = window.locator('.shell-footer');
      const header = window.locator('.shell-header');
      await expect(footer).toHaveCSS('filter', 'none');
      await openInspectorView(window, 'Log explorer');
      await expect(footer).toHaveCSS('filter', /blur/);
      await expect(window.locator('.shell-strip')).toHaveCSS('filter', /blur/);
      await expect(header).toHaveCSS('filter', 'none');
      await window.getByRole('button', { name: 'Close the inspector', exact: true }).click();
      await expect(footer).toHaveCSS('filter', 'none');
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('a press outside the sheet folds it, but a press in the title bar does not', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      const close = window.getByRole('button', { name: 'Close the inspector', exact: true });
      await openInspectorView(window, 'Log explorer');
      await window.locator('.shell-title').click();
      await expect(close).toBeVisible();
      await window.locator('.shell-view').click({ position: { x: 40, y: 200 } });
      await expect(close).toBeHidden();
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});
