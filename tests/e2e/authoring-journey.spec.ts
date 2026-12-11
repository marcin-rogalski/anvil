import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Flow } from '@anvil/sdk';
import { disposeHome, launchAnvil, makeHome } from './appHarness';
import { filterLogByType, openInspectorView } from './inspector';
import { seedProposedFlow } from './seedProposedFlow';
import { openSettingsSection } from './settings';
import { openSurface } from './surface';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

const MANIFEST = JSON.stringify({
  id: 'demo.extension',
  version: '1.0.0',
  api: '^1',
  contributions: {
    capabilities: ['demo.echo'],
  },
});

const MODULE = `import { defineCapability, defineExtension, z } from '@anvil/sdk';

const echo = defineCapability({
  id: 'demo.echo',
  description: 'Echoes its input.',
  input: z.object({ text: z.string() }),
  output: z.object({ text: z.string() }),
  run: (input) => input,
});

export default defineExtension({
  id: 'demo.extension',
  version: '1.0.0',
  api: '^1',
  capabilities: [echo],
});
`;

// The flow an agent proposes mid-journey: the same shape the person builds, so the
// journey reads one capability walked through both hands — the person's own and the
// agent's. A human save goes active straight through the gate; a proposal is the
// agent's door, and the decision is the human's.
const proposalFlow: Flow = {
  id: 'demo.e2e-flow',
  name: 'E2E proposal flow',
  trigger: { kind: 'manual' },
  nodes: [{ id: 'step', capability: 'demo.echo' }],
  edges: [],
};

test('the authoring journey designs and runs a flow, decides an agent proposal, and follows the trace', async () => {
  // Startup, an approval, a canvas build, a run and a decision: the 30s default cannot hold them.
  test.setTimeout(180_000);
  const home = makeHome();
  const dbPath = join(home, 'anvil.db');
  // The capability the journey builds must be registered before the palette, the save
  // gate and the run can use it: the external root carries it from the first launch.
  const directory = join(home, 'extensions-external', 'demo');
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'anvil.extension.json'), MANIFEST);
  writeFileSync(join(directory, 'index.js'), MODULE);
  const app = await launchAnvil(home, '0');
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // The person installs the capability the flow is built from.
    await openSettingsSection(window, 'Extensions');
    const row = window.locator('.anvil-expandable-row').filter({ hasText: 'demo.extension' });
    await expect(row.getByText('pending', { exact: true })).toBeVisible({ timeout: 10_000 });
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(row.getByText('active', { exact: true })).toBeVisible({ timeout: 15_000 });

    // The build: a new draft, one capability dropped from the palette, its parameter set.
    await openSurface(window, 'Flow designer');
    await window.getByRole('button', { name: 'New flow', exact: true }).click();
    const paletteEntry = window.locator('.dp-item', { hasText: 'demo.echo' });
    const panelTabs = window.getByRole('tablist', { name: 'Designer panel sections', exact: true });
    const pane = window.locator('.react-flow__pane');
    await paletteEntry.scrollIntoViewIfNeeded();
    const entry = await paletteEntry.boundingBox();
    const frame = await pane.boundingBox();
    if (entry === null || frame === null) {
      throw new Error('the palette item or the canvas is not on screen');
    }
    // The palette drags by pointer: the card lifts, a ghost follows, and the node lands
    // where the ghost does.
    const from = { x: entry.x + 24, y: entry.y + entry.height / 2 };
    const to = { x: frame.x + 320, y: frame.y + frame.height * 0.28 };
    await window.mouse.move(from.x, from.y);
    await window.mouse.down();
    for (let step = 1; step <= 5; step += 1) {
      await window.mouse.move(
        from.x + ((to.x - from.x) * step) / 5,
        from.y + ((to.y - from.y) * step) / 5,
      );
    }
    await window.mouse.up();
    await expect(window.locator('.react-flow__node[data-id="echo"]')).toBeVisible();

    // The parameter commits on Apply: the inspector's form and the toolbar Save are two
    // doors, and the node keeps its default empty params until the first is used.
    await panelTabs.getByRole('tab', { name: 'Inspector', exact: true }).click();
    await window.getByRole('textbox', { name: /^Text/ }).fill('the journey step');
    await window.getByRole('button', { name: 'Apply params', exact: true }).click();

    // The save writes the first revision; the button rests once nothing is unsaved.
    await window.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(window.getByRole('button', { name: 'Save', exact: true })).toBeDisabled({
      timeout: 10_000,
    });

    // The run: the trace opens with the whole run, the single node finished on its edge.
    await window.getByRole('button', { name: 'Run now', exact: true }).click();
    const trace = window.getByRole('complementary', { name: 'Trace', exact: true });
    await expect(trace).toBeVisible({ timeout: 15_000 });
    await expect(trace.getByText('flow.run.started', { exact: true })).toBeVisible();
    await expect(trace.getByText('node.finished', { exact: true })).toHaveCount(1);
    await expect(trace.getByText('flow.run.completed', { exact: true })).toBeVisible();

    // An agent's proposal lands while the person watches their own trace: the agent save
    // the seed writes behind the app's back, then the proposal through the v1 agent
    // surface, over the real gate, against the database the app migrated.
    seedProposedFlow(dbPath, 'rev-journey-proposal', proposalFlow);
    const stdout = execFileSync(
      'pnpm',
      [
        'exec',
        'tsx',
        '.scripts/test-agent.ts',
        'propose-activation',
        '--db',
        dbPath,
        '--revision',
        'rev-journey-proposal',
        '--agent',
        'journey-agent',
      ],
      { cwd: repoRoot, stdio: 'pipe', encoding: 'utf8' },
    );
    if (!stdout.includes('"status": "pending"')) {
      throw new Error(`the agent surface did not propose: ${stdout}`);
    }

    // The decision: the proposal in the Approvals view, named with its author, and the
    // approval empties the queue.
    await openInspectorView(window, 'Approvals');
    const queue = window.getByRole('tabpanel', { name: 'Approvals', exact: true });
    await expect(queue.getByText('demo.e2e-flow', { exact: true })).toBeVisible();
    await expect(queue.getByText('journey-agent', { exact: true })).toBeVisible();
    await window.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(window.getByText('No pending approvals', { exact: true })).toBeVisible();

    // The trace in the inspector: the run the person started and the decision that
    // activated the agent's flow, as facts in the log.
    // The log's first page holds the oldest hundred, so each fact gets the type filter.
    await openInspectorView(window, 'Log explorer');
    await filterLogByType(window, 'flow.run.completed');
    await expect(window.getByText('flow.run.completed', { exact: true }).first()).toBeVisible();
    await filterLogByType(window, 'approval.approved');
    await expect(window.getByText('approval.approved', { exact: true }).first()).toBeVisible();
    await filterLogByType(window, 'flow.activated');
    await expect(window.getByText('flow.activated', { exact: true }).first()).toBeVisible();
  } finally {
    await app.close();
    disposeHome(home);
  }
});
