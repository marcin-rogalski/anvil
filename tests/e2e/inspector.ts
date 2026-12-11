import { expect, type Page } from '@playwright/test';

export async function openInspectorView(window: Page, title: string): Promise<void> {
  const inspector = window.getByRole('complementary', { name: 'Inspector', exact: true });
  if (!(await inspector.isVisible())) {
    await window.getByRole('button', { name: 'Inspector', exact: true }).click();
  }
  await inspector.getByRole('tab', { name: title, exact: true }).click();
  await expect(inspector).toBeVisible();
}

/** Narrows the log explorer to one fact type: its first page holds the oldest hundred. */
export async function filterLogByType(window: Page, type: string): Promise<void> {
  await window.getByRole('textbox', { name: 'Type', exact: true }).fill(type);
}
