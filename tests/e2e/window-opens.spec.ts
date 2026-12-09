import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { openSettingsSection } from './settings';

test('window opens with the shell', async () => {
  // Hermetic by construction: a temp database and temp extension roots, so the run
  // never touches the developer's real userData and survives whatever is installed.
  const home = mkdtempSync(join(tmpdir(), 'anvil-e2e-'));
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: join(home, 'anvil.db'),
      ANVIL_FIRST_PARTY_EXTENSIONS: join(home, 'extensions-first'),
      ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
      ANVIL_WEBHOOK_PORT: '0',
    },
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible();
    // No extension is installed under the hermetic roots, so the strip holds no surface tab and
    // the content region shows its empty state.
    await expect(window.getByText('No views registered', { exact: true })).toBeVisible();
  } finally {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('settings opens the extensions surface', async () => {
  const home = mkdtempSync(join(tmpdir(), 'anvil-e2e-'));
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: join(home, 'anvil.db'),
      ANVIL_FIRST_PARTY_EXTENSIONS: join(home, 'extensions-first'),
      ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
      ANVIL_WEBHOOK_PORT: '0',
    },
  });
  try {
    const window = await app.firstWindow();
    await openSettingsSection(window, 'Extensions');
    // The hermetic roots hold nothing, so the section shows its empty state —
    // proof the gear works, the fetch crosses the bridge and the view renders.
    await expect(window.getByText('No extensions installed', { exact: true })).toBeVisible();
  } finally {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('the inspector opens from the header and holds the extension registry', async () => {
  const home = mkdtempSync(join(tmpdir(), 'anvil-e2e-'));
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: join(home, 'anvil.db'),
      ANVIL_FIRST_PARTY_EXTENSIONS: join(home, 'extensions-first'),
      ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
      ANVIL_WEBHOOK_PORT: '0',
    },
  });
  try {
    const window = await app.firstWindow();
    const inspector = window.getByRole('complementary', { name: 'Inspector', exact: true });
    await expect(inspector).toBeHidden();
    await window.getByRole('button', { name: 'Inspector', exact: true }).click();
    await expect(inspector.getByRole('tab', { name: 'Extensions', exact: true })).toBeVisible();
    await expect(inspector.getByText('No extensions installed', { exact: true })).toBeVisible();
    await inspector.getByRole('button', { name: 'Close the inspector', exact: true }).click();
    await expect(inspector).toBeHidden();
  } finally {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test('a test run opens the window off every display and leaves the focus where it was', async () => {
  const home = mkdtempSync(join(tmpdir(), 'anvil-e2e-'));
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: join(home, 'anvil.db'),
      ANVIL_FIRST_PARTY_EXTENSIONS: join(home, 'extensions-first'),
      ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
    },
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible();
    const placement = await app.evaluate(({ BrowserWindow, screen }) => {
      const [shown] = BrowserWindow.getAllWindows();
      const bounds = shown?.getBounds();
      const isOnAnyDisplay =
        bounds !== undefined &&
        screen.getAllDisplays().some(({ bounds: display }) => {
          const overlapsX =
            bounds.x < display.x + display.width && bounds.x + bounds.width > display.x;
          const overlapsY =
            bounds.y < display.y + display.height && bounds.y + bounds.height > display.y;
          return overlapsX && overlapsY;
        });
      return { isVisible: shown?.isVisible(), isFocused: shown?.isFocused(), isOnAnyDisplay };
    });
    expect(placement).toEqual({ isVisible: true, isFocused: false, isOnAnyDisplay: false });
    // The page still paints and animates while nothing can see it.
    expect(await window.evaluate(() => document.visibilityState)).toBe('visible');
    expect(
      await window.evaluate(
        () => new Promise<boolean>((done) => requestAnimationFrame(() => done(true))),
      ),
    ).toBe(true);
  } finally {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  }
});
