import { expect, type Page } from '@playwright/test';

export async function openInspectorView(
  window: Page,
  title: string,
  options: { wide?: boolean } = {},
): Promise<void> {
  const inspector = window.getByRole('complementary', { name: 'Inspector', exact: true });
  if (!(await inspector.isVisible())) {
    await window.getByRole('button', { name: 'Inspector', exact: true }).click();
  }
  await inspector.getByRole('tab', { name: title, exact: true }).click();
  const widen = inspector.getByRole('button', { name: 'Widen the inspector', exact: true });
  if (options.wide === true && (await widen.getAttribute('aria-pressed')) !== 'true') {
    await widen.click();
  }
  await expect(inspector).toBeVisible();
}
