import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, _electron as electron } from '@playwright/test';
import type { Flow } from '@anvil/sdk';
import { seedProposedFlow } from './seedProposedFlow';
import { openSurface } from './surface';

const repoExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));

// The performance decision this spec records: the canvas configures no virtualization,
// and a 200-node flow renders and pans without it. The smoke is the evidence; the day a
// real flow outgrows this budget, virtualization becomes a proposal with a number.
const NODE_COUNT = 200;

// One chain of 200 nodes: the longest shape the derived layout produces, and every node
// carries a capability the registry never saw — rendering must not depend on schemas.
const smokeFlow = (): Flow => ({
  id: 'flow.perf.smoke',
  name: 'Perf smoke',
  trigger: { kind: 'manual' },
  nodes: Array.from({ length: NODE_COUNT }, (_, index) => ({
    id: `n${index}`,
    capability: 'demo.echo',
  })),
  edges: Array.from({ length: NODE_COUNT - 1 }, (_, index) => ({
    from: { node: `n${index}` },
    to: { node: `n${index + 1}`, input: 'text' },
  })),
});

test('the canvas renders and pans a 200-node flow', async () => {
  // Launch, a seed and the render: the 30s default leaves no room for a slow machine.
  test.setTimeout(120_000);
  const home = mkdtempSync(join(tmpdir(), 'anvil-perf-'));
  mkdirSync(join(home, 'extensions-external'), { recursive: true });
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: join(home, 'anvil.db'),
      ANVIL_FIRST_PARTY_EXTENSIONS: repoExtensions,
      ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
      ANVIL_WEBHOOK_PORT: '0',
    },
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible({
      timeout: 15000,
    });
    // The app owns the schema: seed once the shell has started.
    seedProposedFlow(join(home, 'anvil.db'), 'rev-perf-smoke', smokeFlow());

    await openSurface(window, 'Flow designer');
    // The seed wrote the flow behind the app's back, recording no fact the list listens for.
    await window.getByRole('button', { name: 'Refresh', exact: true }).click();
    await window
      .getByRole('list', { name: 'Flows', exact: true })
      .locator('.anvil-list-item-main', { hasText: 'Perf smoke' })
      .click();

    // The render budget: every node of the chain, plus the trigger's card, appears within
    // ten seconds of opening.
    await expect(window.locator('.react-flow__node')).toHaveCount(NODE_COUNT + 1, {
      timeout: 10000,
    });

    // Pan from a quarter down the pane, 40px right of the floating flow list: the chain is
    // one row the fit centres vertically, so the drag moves the canvas, not a node. The top
    // edge holds the proposed notice, the bottom-left the zoom controls, the right the panel.
    const viewport = window.locator('.react-flow__viewport');
    const before = await viewport.getAttribute('style');
    const pane = await window.locator('.react-flow__pane').boundingBox();
    if (pane === null) {
      throw new Error('the canvas pane is not on screen');
    }
    const from = { x: pane.x + 300, y: pane.y + pane.height / 4 };
    await window.mouse.move(from.x, from.y);
    await window.mouse.down();
    for (let step = 1; step <= 5; step += 1) {
      await window.mouse.move(from.x + step * 20, from.y + step * 10);
    }
    await window.mouse.up();
    expect(await viewport.getAttribute('style')).not.toBe(before);
  } finally {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  }
});
