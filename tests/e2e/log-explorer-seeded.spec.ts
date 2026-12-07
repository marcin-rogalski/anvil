import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, _electron as electron } from '@playwright/test';
import type { ElectronApplication } from '@playwright/test';
import { seedFacts } from './seedFacts';
import type { SeedFact } from './seedFacts';

const repoExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));

interface SeededApp {
  app: ElectronApplication;
  home: string;
}

// The first-party root is the repository's extensions/, so the menu carries the log
// explorer; the log itself is seeded straight into the database the app migrated.
const launchSeeded = async (facts: readonly SeedFact[]): Promise<SeededApp> => {
  const home = mkdtempSync(join(tmpdir(), 'anvil-e2e-'));
  const dbPath = join(home, 'anvil.db');
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: dbPath,
      ANVIL_FIRST_PARTY_EXTENSIONS: repoExtensions,
      ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
      ANVIL_WEBHOOK_PORT: '0',
    },
  });
  try {
    const window = await app.firstWindow();
    // The menu entry exists only once startShell finished, so seeding here cannot
    // race the startup writes that created the schema.
    await expect(window.getByRole('button', { name: 'Log explorer', exact: true })).toBeVisible({
      timeout: 15000,
    });
    seedFacts(dbPath, facts);
    return { app, home };
  } catch (error) {
    await app.close();
    rmSync(home, { recursive: true, force: true });
    throw error;
  }
};

const closeSeeded = async ({ app, home }: SeededApp): Promise<void> => {
  await app.close();
  rmSync(home, { recursive: true, force: true });
};

const bulkFacts = (count: number): SeedFact[] =>
  Array.from({ length: count }, (_unused, index) => ({
    id: `seed-${index}`,
    time: new Date(Date.UTC(2026, 11, 6, 10, index)).toISOString(),
    type: 'seed.fact',
    source: 'seed',
    traceId: 'seed-trace',
  }));

const traceFacts: SeedFact[] = [
  {
    id: 'trace-run',
    time: '2026-12-06T10:00:00.000Z',
    type: 'flow.run.started',
    source: 'flow',
    traceId: 'seeded-trace',
    spanId: 'span-run',
  },
  {
    id: 'trace-node-a',
    time: '2026-12-06T10:00:00.100Z',
    type: 'flow.node.a',
    source: 'flow',
    traceId: 'seeded-trace',
    spanId: 'span-node-a',
    parentSpanId: 'span-run',
  },
  {
    id: 'trace-rejected',
    time: '2026-12-06T10:00:00.150Z',
    type: 'flow.rejected',
    source: 'flow',
    traceId: 'seeded-trace',
    parentSpanId: 'span-node-a',
    priority: 'critical',
  },
  {
    id: 'trace-node-b',
    time: '2026-12-06T10:00:00.250Z',
    type: 'flow.node.b',
    source: 'flow',
    traceId: 'seeded-trace',
    parentSpanId: 'span-run',
  },
];

test('the log explorer pages a seeded log', async () => {
  const seeded = await launchSeeded(bulkFacts(150));
  try {
    const window = await seeded.app.firstWindow();
    // The view auto-mounted at startup and fetched before the seed landed; a direct
    // seed bypasses the bus a live tail would have used, so reload to fetch fresh.
    await window.reload();
    await expect(window.getByRole('button', { name: 'Log explorer', exact: true })).toBeVisible({
      timeout: 15000,
    });
    const rows = window.getByRole('row');
    // The first page is exactly the usecase's default limit, whatever the startup facts.
    await expect(rows).toHaveCount(101, { timeout: 10000 });
    const loadMore = window.getByRole('button', { name: 'Load more', exact: true });
    await expect(loadMore).toBeVisible();
    await loadMore.click();
    await expect(loadMore).toBeHidden({ timeout: 10000 });
    expect(await rows.count()).toBeGreaterThan(101);
  } finally {
    await closeSeeded(seeded);
  }
});

test('the waterfall renders a seeded run trace', async () => {
  const seeded = await launchSeeded(traceFacts);
  try {
    const window = await seeded.app.firstWindow();
    await window.getByRole('button', { name: 'Log explorer', exact: true }).click();
    await window.getByRole('textbox', { name: 'Trace', exact: true }).fill('seeded-trace');
    const traceRows = window.locator('.anvil-trace-row');
    await expect(traceRows).toHaveCount(4, { timeout: 10000 });
    await expect(window.locator('.anvil-trace-row.is-critical')).toHaveCount(1);
    // Children render as a nested list: indentation is structure, not decoration.
    await expect(
      window.locator('.anvil-trace-waterfall .anvil-trace-waterfall').first(),
    ).toBeVisible();
    await expect(window.getByText('+250ms', { exact: true })).toBeVisible();
  } finally {
    await closeSeeded(seeded);
  }
});
