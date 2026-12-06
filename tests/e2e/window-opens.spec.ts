import { expect, test, _electron as electron } from '@playwright/test';

test('window opens and the placeholder is visible', async () => {
  const app = await electron.launch({ args: ['.'] });
  const window = await app.firstWindow();
  await expect(window.getByText('Anvil scaffold', { exact: true })).toBeVisible();
  await app.close();
});
