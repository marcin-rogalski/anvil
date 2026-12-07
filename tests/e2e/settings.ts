import type { Page } from '@playwright/test';

export async function openSettingsSection(window: Page, title: string): Promise<void> {
  await window.getByRole('tab', { name: 'Settings', exact: true }).click();
  await window
    .getByRole('complementary', { name: 'Settings sidebar', exact: true })
    .getByRole('button', { name: title, exact: true })
    .click();
}
