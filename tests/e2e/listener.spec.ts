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

interface PreloadBridge {
  invoke(channel: string, request: unknown): Promise<{ status: string }>;
}

function saveListenerPort(window: Page, port: number): Promise<{ status: string }> {
  return window.evaluate(
    (listenerPort) =>
      (window as unknown as { anvil: PreloadBridge }).anvil.invoke('preferences.save', {
        changes: { listenerPort },
      }),
    port,
  );
}

async function setPort(window: Page, port: number): Promise<void> {
  const field = window.getByRole('textbox', { name: 'Port', exact: true });
  await field.fill(String(port));
  await field.press('Enter');
}

test('a stored port is served after a restart, a port set in settings moves the listener, and a busy port keeps the old one', async () => {
  const home = makeHome();
  const portA = await freePort();
  const portB = await freePort();
  const portC = await freePort();
  let held: Server | undefined;
  try {
    // The environment pins the first run to an ephemeral port, so it never binds the default one.
    const seeding = await launchAnvil(home, '0');
    try {
      const window = await seeding.firstWindow();
      await expect(window.locator('html')).toHaveAttribute('data-theme', 'dark', {
        timeout: 15000,
      });
      const saved = await saveListenerPort(window, portA);
      expect(saved.status).toBe('saved');
    } finally {
      await seeding.close();
    }

    const journey = await launchAnvil(home, null);
    try {
      const window = await journey.firstWindow();
      await expect(window.getByText('MCP ready', { exact: true })).toBeVisible({ timeout: 15000 });
      await expect(
        window.locator('.shell-footer-system').getByText(`Listening on :${portA}`, { exact: true }),
      ).toBeVisible();
      await openSettingsSection(window, 'Listener and MCP');
      await expect(window.getByRole('textbox', { name: 'MCP address', exact: true })).toHaveValue(
        `http://127.0.0.1:${portA}/mcp`,
      );
      const served = await fetch(`http://127.0.0.1:${portA}/`);
      expect(served.status).toBeGreaterThan(0);

      await setPort(window, portC);
      await expect(window.getByRole('textbox', { name: 'MCP address', exact: true })).toHaveValue(
        `http://127.0.0.1:${portC}/mcp`,
      );
      const moved = await fetch(`http://127.0.0.1:${portC}/`);
      expect(moved.status).toBeGreaterThan(0);

      held = await holdPort(portB);
      await setPort(window, portB);
      await expect(
        window.getByRole('alert').filter({
          hasText: `Port ${portB} is in use. The listener stays on ${portC}.`,
        }),
      ).toBeVisible();
      await expect(window.getByRole('textbox', { name: 'MCP address', exact: true })).toHaveValue(
        `http://127.0.0.1:${portC}/mcp`,
      );
      const stillServing = await fetch(`http://127.0.0.1:${portC}/`);
      expect(stillServing.status).toBeGreaterThan(0);
    } finally {
      await journey.close();
    }
  } finally {
    if (held !== undefined) {
      const server = held;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    disposeHome(home);
  }
});
