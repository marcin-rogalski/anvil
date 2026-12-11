import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { openInspectorView } from './inspector';
import { openSettingsSection } from './settings';
import { openSurface } from './surface';

const surfaceTabIds = async (window: Page): Promise<string[]> => {
  const tabs = window.getByRole('tablist', { name: 'Surfaces', exact: true }).getByRole('tab');
  return tabs.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('data-tab-id') ?? ''),
  );
};

test('the surfaces walk by keyboard alone and the shortcuts reach them', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    const tabs = window.getByRole('tablist', { name: 'Surfaces', exact: true });
    await expect(tabs).toBeVisible({ timeout: 15_000 });
    // The strip renders before the extension surfaces register; the walk waits for them.
    await expect
      .poll(async () => (await surfaceTabIds(window)).filter((id) => id !== 'settings').length, {
        timeout: 15_000,
      })
      .toBeGreaterThanOrEqual(2);
    const surfaces = (await surfaceTabIds(window)).filter((id) => id !== 'settings');
    const surfaceAt = (index: number): string => {
      const id = surfaces[index];
      if (id === undefined) {
        throw new Error('the surface tab is missing');
      }
      return id;
    };
    const tabFor = (id: string): ReturnType<Page['locator']> =>
      window.locator(`[data-tab-id="${id}"]`);

    // The shortcuts reach the surfaces by position: ⌘1 the first, ⌘2 the second.
    await window.keyboard.press('Meta+1');
    await expect(tabFor(surfaceAt(0))).toHaveAttribute('aria-selected', 'true');
    await window.keyboard.press('Meta+2');
    await expect(tabFor(surfaceAt(1))).toHaveAttribute('aria-selected', 'true');

    // The arrow walk: focus the first surface's tab, and the arrows carry the selection
    // from wherever it stands — focus follows, and only the selected tab stays tabbable.
    await window.keyboard.press('Meta+1');
    await tabFor(surfaceAt(0)).focus();
    await window.keyboard.press('ArrowRight');
    await expect(tabFor(surfaceAt(1))).toHaveAttribute('aria-selected', 'true');
    await expect
      .poll(() =>
        window.evaluate(() =>
          document.activeElement instanceof HTMLElement
            ? document.activeElement.dataset.tabId
            : null,
        ),
      )
      .toBe(surfaces[1]);
    await expect(tabFor(surfaceAt(0))).toHaveAttribute('tabindex', '-1');
    await expect(tabFor(surfaceAt(1))).toHaveAttribute('tabindex', '0');
    await window.keyboard.press('ArrowLeft');
    await expect(tabFor(surfaceAt(0))).toHaveAttribute('aria-selected', 'true');
    // End reaches the settings gear, Home the first surface.
    await window.keyboard.press('End');
    await expect(tabFor('settings')).toHaveAttribute('aria-selected', 'true');
    await window.keyboard.press('Home');
    await expect(tabFor(surfaceAt(0))).toHaveAttribute('aria-selected', 'true');
  } finally {
    await app.close();
    disposeHome(home);
  }
});

test('focus stays visible and walks in document order', async () => {
  test.setTimeout(60_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await openSurface(window, 'Chat');
    // The model picker is the one stop the composer draws from the models feed, and the
    // walk counts it; under parallel load the feed can arrive after the first Tab.
    await expect(window.getByRole('button', { name: /Select the model/ })).toBeVisible({
      timeout: 15_000,
    });
    // The prompt textarea shows focus through its box's border, not its own ring;
    // the box's colour before the walk is what the stop is measured against.
    const borderBaseline = await window.evaluate(() => {
      const box = document.querySelector('.cv-prompt-box');
      return box === null ? null : getComputedStyle(box).borderTopColor;
    });
    expect(borderBaseline).not.toBeNull();
    // The ring shows only on the element holding focus, so each stop is measured
    // as focus lands, not once after the walk.
    await window.evaluate((baseline) => {
      const frame = window as unknown as { focusLog?: { el: Element; visible: boolean }[] };
      frame.focusLog = [];
      document.addEventListener('focusin', (event) => {
        const el = event.target as Element;
        const ring = getComputedStyle(el).outlineStyle !== 'none';
        const box = el.closest('.cv-prompt-box');
        const promptBorder = box === null ? null : getComputedStyle(box).borderTopColor;
        frame.focusLog?.push({
          el,
          visible: ring || (promptBorder !== null && promptBorder !== baseline),
        });
      });
    }, borderBaseline);
    // Six stops: the chat surface cycles past its last control, and the walk stays
    // forward for exactly this many before the wrap-around.
    for (let stop = 0; stop < 6; stop += 1) {
      await window.keyboard.press('Tab');
    }
    const report = await window.evaluate(() => {
      const frame = window as unknown as { focusLog: { el: Element; visible: boolean }[] };
      const log = frame.focusLog;
      let ordered = true;
      for (let index = 1; index < log.length; index += 1) {
        const before = log.at(index - 1)?.el;
        const after = log.at(index)?.el;
        const follows =
          before === undefined || after === undefined
            ? 0
            : before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING;
        if (follows === 0) ordered = false;
      }
      return { count: log.length, ordered, visible: log.map((stop) => stop.visible) };
    });
    expect(report.count).toBeGreaterThanOrEqual(6);
    expect(report.ordered).toBe(true);
    for (const visible of report.visible) {
      expect(visible).toBe(true);
    }
    // Shift+Tab walks back: the walk lands on the stop before the last one.
    await window.keyboard.press('Shift+Tab');
    const returned = await window.evaluate(() => {
      const frame = window as unknown as { focusLog: { el: Element; visible: boolean }[] };
      const log = frame.focusLog;
      return log.length >= 3 && log.at(-1)?.el === log.at(-3)?.el;
    });
    expect(returned).toBe(true);
  } finally {
    await app.close();
    disposeHome(home);
  }
});

test('the ARIA states say what the pointer sees', async () => {
  test.setTimeout(90_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    // The inspector's tabs name their panel, and the panel names the tab that owns it.
    await openInspectorView(window, 'Log explorer');
    const inspectorTabs = window.getByRole('tablist', { name: 'Inspector views', exact: true });
    const logTab = inspectorTabs.getByRole('tab', { name: 'Log explorer', exact: true });
    await expect(logTab).toHaveAttribute('aria-selected', 'true');
    await expect(logTab).toHaveAttribute('aria-controls', 'inspector-panel');
    const panel = window.locator('#inspector-panel');
    await expect(panel).toHaveAttribute('role', 'tabpanel');
    const logTabId = await logTab.getAttribute('id');
    expect(logTabId).not.toBeNull();
    await expect(panel).toHaveAttribute('aria-labelledby', logTabId ?? '');

    // The arrows move the selection, and the panel follows the tab that owns it.
    await logTab.focus();
    await window.keyboard.press('ArrowRight');
    const approvalsTab = inspectorTabs.getByRole('tab', { name: 'Approvals', exact: true });
    await expect(approvalsTab).toHaveAttribute('aria-selected', 'true');
    const approvalsTabId = await approvalsTab.getAttribute('id');
    await expect(panel).toHaveAttribute('aria-labelledby', approvalsTabId ?? '');
    await window.getByRole('button', { name: 'Close the inspector', exact: true }).click();

    // The extensions row opens on its header from the keyboard, and says so in its state.
    await openSettingsSection(window, 'Extensions');
    const row = window.locator('.anvil-expandable-row').filter({ hasText: 'log.explorer' });
    const header = row.getByRole('button', { name: 'log.explorer', exact: true });
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await header.focus();
    await window.keyboard.press('Enter');
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    const descriptionId = await header.getAttribute('aria-controls');
    const described = await window.evaluate((id) => {
      const element = id === null ? null : document.getElementById(id);
      return element === null ? null : element.textContent;
    }, descriptionId);
    expect(described).toContain('First party');
    await header.focus();
    await window.keyboard.press('Enter');
    await expect(header).toHaveAttribute('aria-expanded', 'false');
  } finally {
    await app.close();
    disposeHome(home);
  }
});

test('reduced motion drops the transitions', async () => {
  test.setTimeout(60_000);
  const home = makeHome();
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    const tab = window.locator('.anvil-surface-tab').first();
    await window.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(tab).toHaveCSS('transition-duration', '0.12s, 0.12s, 0.12s');
    await window.emulateMedia({ reducedMotion: 'reduce' });
    await expect(tab).toHaveCSS('transition-duration', '0s');
  } finally {
    await app.close();
    disposeHome(home);
  }
});
