import { once } from 'node:events';
import { createServer } from 'node:http';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from '@playwright/test';
import type { ElectronApplication } from '@playwright/test';

const repoExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));
const webhookIntakeFixture = fileURLToPath(
  new URL('../fixtures/extensions/webhook-intake', import.meta.url),
);

// The shipped extensions plus the test-only webhook intake: a first-party root approves
// itself, which an external folder would not, and no shipped extension owns an HTTP flow.
export const makeFirstPartyRootWithWebhookIntake = (home: string): string => {
  const root = join(home, 'first-party');
  cpSync(repoExtensions, root, {
    recursive: true,
    filter: (source) => basename(source) !== 'node_modules',
  });
  cpSync(webhookIntakeFixture, join(root, 'webhook-intake'), { recursive: true });
  return root;
};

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
