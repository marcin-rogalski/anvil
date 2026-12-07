import { expect, test } from '@playwright/test';
import { disposeHome, launchAnvil, makeHome } from './chatHarness';
import { openInspectorView } from './inspector';

test('the inspector sheet slides in, and reduced motion skips the slide', async () => {
  const home = makeHome();
  try {
    const app = await launchAnvil(home, '0');
    try {
      const window = await app.firstWindow();
      await openInspectorView(window, 'Log explorer');
      const sheet = window.getByRole('complementary', { name: 'Inspector', exact: true });
      await expect(sheet).toHaveCSS('animation-name', 'anvil-drawer-slide-in');

      await window.emulateMedia({ reducedMotion: 'reduce' });
      await window.getByRole('button', { name: 'Close the inspector', exact: true }).click();
      await openInspectorView(window, 'Log explorer');
      await expect(sheet).toHaveCSS('animation-name', 'none');
    } finally {
      await app.close();
    }
  } finally {
    disposeHome(home);
  }
});
