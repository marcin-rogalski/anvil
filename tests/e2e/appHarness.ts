import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from '@playwright/test';
import type { ElectronApplication } from '@playwright/test';

const repoExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));

export async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the probe did not bind a port');
  }
  const { port } = address;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

// A null webhookPort leaves the port to the stored preference: the variable is dropped
// from the inherited environment too, or an outer ANVIL_WEBHOOK_PORT would pin it.
export const launchAnvil = async (
  home: string,
  webhookPort: string | null,
  firstParty?: string,
): Promise<ElectronApplication> => {
  const env: Record<string, string | undefined> = {
    ...process.env,
    ANVIL_DB_PATH: join(home, 'anvil.db'),
    ANVIL_FIRST_PARTY_EXTENSIONS: firstParty ?? repoExtensions,
    ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
  };
  if (webhookPort === null) {
    delete env.ANVIL_WEBHOOK_PORT;
  } else {
    env.ANVIL_WEBHOOK_PORT = webhookPort;
  }
  return electron.launch({ args: ['.'], env: env as Record<string, string> });
};

export const makeHome = (): string => mkdtempSync(join(tmpdir(), 'anvil-'));

export const disposeHome = (home: string): void => rmSync(home, { recursive: true, force: true });
