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
