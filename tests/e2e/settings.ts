import type { Page } from '@playwright/test';

export async function openSettingsSection(window: Page, title: string): Promise<void> {
  // The Settings tab toggles settings, so clicking it from inside settings would leave.
  const tab = window.getByRole('tab', { name: 'Settings', exact: true });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  await window
    .getByRole('complementary', { name: 'Settings sidebar', exact: true })
    .getByRole('button', { name: title, exact: true })
    .click();
}
