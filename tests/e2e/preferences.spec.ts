import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './chatHarness';
import { openSettingsSection } from './settings';

test('a theme chosen in settings paints every surface and survives a restart', async () => {
  const home = makeHome();
  try {
    const first = await launchAnvil(home, '0');
    try {
      const window = await first.firstWindow();
      const html = window.locator('html');
      await expect(html).toHaveAttribute('data-theme', 'dark', { timeout: 15000 });
      await openSettingsSection(window, 'Appearance');
      await window.getByRole('radio', { name: /^Light/ }).check();
      await expect(html).toHaveAttribute('data-theme', 'light');
    } finally {
      await first.close();
    }

    const second = await launchAnvil(home, '0');
    try {
      const window = await second.firstWindow();
      await expect(window.locator('html')).toHaveAttribute('data-theme', 'light', {
        timeout: 15000,
      });
      await openSettingsSection(window, 'Appearance');
      await expect(window.getByRole('radio', { name: /^Light/ })).toBeChecked();
    } finally {
      await second.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('the follow-system theme paints from the OS and follows its changes', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      const html = window.locator('html');
      await expect(html).toHaveAttribute('data-theme', 'dark', { timeout: 15000 });
      await window.emulateMedia({ colorScheme: 'light' });
      await openSettingsSection(window, 'Appearance');
      await window.getByRole('radio', { name: /^Follow system/ }).check();
      await expect(html).toHaveAttribute('data-theme', 'light');
      await window.emulateMedia({ colorScheme: 'dark' });
      await expect(html).toHaveAttribute('data-theme', 'dark');
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('start minimized launches into the menu bar without a window', async () => {
  const home = makeHome();
  try {
    const first = await launchAnvil(home, '0');
    try {
      const window = await first.firstWindow();
      await openSettingsSection(window, 'General');
      const toggle = window.getByRole('switch', { name: 'Start minimized', exact: true });
      await toggle.click();
      await expect(toggle).toBeChecked();
    } finally {
      await first.close();
    }

    const second = await launchAnvil(home, '0');
    try {
      // Startup gets generous time: a window that was going to appear appears early.
      await new Promise((resolve) => setTimeout(resolve, 5000));
      expect(second.windows().length).toBe(0);
    } finally {
      await second.close();
    }
  } finally {
    disposeHome(home);
  }
});

test('closing the last window quits Anvil once keep running is turned off', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    const exited = new Promise<void>((resolve) => app.process().once('exit', () => resolve()));
    const window = await app.firstWindow();
    await openSettingsSection(window, 'General');
    const keepRunning = window.getByRole('switch', {
      name: 'Keep running with every window closed',
      exact: true,
    });
    await expect(keepRunning).toBeChecked({ timeout: 15000 });
    await keepRunning.click();
    await expect(keepRunning).not.toBeChecked();
    await window.close();
    await exited;
  } finally {
    disposeHome(home);
  }
});
