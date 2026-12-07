import { once } from 'node:events';
import { createServer, type Server } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { disposeHome, freePort, launchAnvil, makeHome } from './chatHarness';
import { openSettingsSection } from './settings';

async function holdPort(port: number): Promise<Server> {
  const server = createServer();
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

async function setPort(window: Page, port: number): Promise<void> {
  const field = window.getByRole('textbox', { name: 'Port', exact: true });
  await field.fill(String(port));
  await field.press('Enter');
}

test('a port set in settings moves the listener, holds across a restart, and a busy port keeps the old one', async () => {
  const home = makeHome();
  const portA = await freePort();
  const portB = await freePort();
  let held: Server | undefined;
  try {
    const first = await launchAnvil(home, null);
    try {
      const window = await first.firstWindow();
      await openSettingsSection(window, 'Listener and MCP');
      await expect(window.getByRole('textbox', { name: 'Port', exact: true })).toBeEnabled({
        timeout: 15000,
      });
      await setPort(window, portA);
      await expect(window.getByRole('textbox', { name: 'MCP address', exact: true })).toHaveValue(
        `http://127.0.0.1:${portA}/mcp`,
      );
      const answer = await fetch(`http://127.0.0.1:${portA}/`);
      expect(answer.status).toBeGreaterThan(0);
    } finally {
      await first.close();
    }

    const second = await launchAnvil(home, null);
    try {
      const window = await second.firstWindow();
      await expect(window.getByText('MCP ready', { exact: true })).toBeVisible({ timeout: 15000 });
      await openSettingsSection(window, 'Listener and MCP');
      await expect(window.getByRole('textbox', { name: 'MCP address', exact: true })).toHaveValue(
        `http://127.0.0.1:${portA}/mcp`,
      );

      held = await holdPort(portB);
      await setPort(window, portB);
      await expect(
        window.getByRole('alert').filter({
          hasText: `Port ${portB} is in use. The listener stays on ${portA}.`,
        }),
      ).toBeVisible();
      await expect(window.getByRole('textbox', { name: 'MCP address', exact: true })).toHaveValue(
        `http://127.0.0.1:${portA}/mcp`,
      );
      const stillServing = await fetch(`http://127.0.0.1:${portA}/`);
      expect(stillServing.status).toBeGreaterThan(0);
    } finally {
      await second.close();
    }
  } finally {
    if (held !== undefined) {
      const server = held;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    disposeHome(home);
  }
});
