import { expect, type Page } from '@playwright/test';

export async function openSurface(window: Page, title: string): Promise<void> {
  const inspector = window.getByRole('complementary', { name: 'Inspector', exact: true });
  if (await inspector.isVisible()) {
    await inspector.getByRole('button', { name: 'Close the inspector', exact: true }).click();
    await expect(inspector).toBeHidden();
  }
  const tab = window
    .getByRole('tablist', { name: 'Surfaces', exact: true })
    .getByRole('tab', { name: title, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}
