import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, _electron as electron } from '@playwright/test';
import type { ElectronApplication } from '@playwright/test';
import { openSettingsSection } from './settings';
import { openSurface } from './surface';

const repoExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));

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

type Box = { x: number; y: number; width: number; height: number };

// True unless both readings exist and agree within half a pixel: the canvas still moves.
const moved = (a: Box | null, b: Box | null): boolean =>
  a === null ||
  b === null ||
  Math.abs(a.x - b.x) >= 0.5 ||
  Math.abs(a.y - b.y) >= 0.5 ||
  Math.abs(a.width - b.width) >= 0.5 ||
  Math.abs(a.height - b.height) >= 0.5;

// The capability the journey wires must be registered before the graph validates: the
// palette, the save gate and the run all read the registry the loaded module fills.
const launch = async (home: string): Promise<ElectronApplication> => {
  const directory = join(home, 'extensions-external', 'demo');
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'anvil.extension.json'), MANIFEST);
  writeFileSync(join(directory, 'index.js'), MODULE);
  return electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      ANVIL_DB_PATH: join(home, 'anvil.db'),
      ANVIL_FIRST_PARTY_EXTENSIONS: repoExtensions,
      ANVIL_EXTERNAL_EXTENSIONS: join(home, 'extensions-external'),
      ANVIL_WEBHOOK_PORT: '0',
    },
  });
};

test('the canvas journey builds, saves, runs and inspects a flow', async () => {
  // Launch, an extension approval and a dozen canvas steps: the 30s default cannot hold them.
  test.setTimeout(180_000);
  const home = mkdtempSync(join(tmpdir(), 'anvil-designer-'));
  const app = await launch(home);
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible({
      timeout: 15000,
    });

    await openSettingsSection(window, 'Extensions');
    const row = window.locator('.anvil-expandable-row').filter({ hasText: 'demo.extension' });
    await expect(row.getByText('pending', { exact: true })).toBeVisible({ timeout: 10000 });
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(row.getByText('active', { exact: true })).toBeVisible({ timeout: 15000 });

    // The journey starts from nothing: a new draft on the empty canvas.
    await openSurface(window, 'Flow designer');
    await window.getByRole('button', { name: 'New flow', exact: true }).click();

    // Two capabilities from the palette: the first carries the id the second binds to.
    const paletteEntry = window.locator('.dp-item', { hasText: 'demo.echo' });
    const panelTabs = window.getByRole('tablist', { name: 'Designer panel sections', exact: true });
    // The palette drags by pointer: the card lifts, a ghost follows, and the node lands where
    // the ghost does. A new flow's canvas is empty — the trigger is the bar above it, not a
    // card — so the drops aim at the pane itself, between the flow list and the side panel.
    const pane = window.locator('.react-flow__pane');
    const dropOnCanvas = async (slot: 'left' | 'right'): Promise<void> => {
      // The palette lists every capability, so the entry can sit below the panel's fold:
      // its layout box would then point at the footer, and the drag would never start.
      await paletteEntry.scrollIntoViewIfNeeded();
      const entry = await paletteEntry.boundingBox();
      const frame = await pane.boundingBox();
      if (entry === null || frame === null) {
        throw new Error('the palette item or the canvas is not on screen');
      }
      const from = { x: entry.x + 24, y: entry.y + entry.height / 2 };
      const to =
        slot === 'left'
          ? { x: frame.x + 320, y: frame.y + frame.height * 0.28 }
          : { x: frame.x + frame.width * 0.52, y: frame.y + frame.height * 0.62 };
      await window.mouse.move(from.x, from.y);
      await window.mouse.down();
      for (let step = 1; step <= 5; step += 1) {
        await window.mouse.move(
          from.x + ((to.x - from.x) * step) / 5,
          from.y + ((to.y - from.y) * step) / 5,
        );
      }
      await window.mouse.up();
    };
    await dropOnCanvas('left');
    // The new node's schema form lives behind the Inspector tab.
    await panelTabs.getByRole('tab', { name: 'Inspector', exact: true }).click();
    // The label carries a required "*", and an extension switch's name contains "text"
    // inside "context", so the field is named by role and prefix.
    await window.getByRole('textbox', { name: /^Text/ }).fill('demo.echo');
    // The inspector's schema form commits its fields on submit; the toolbar Save writes
    // the document, so without this click the node keeps its default empty params.
    await window.getByRole('button', { name: 'Apply params', exact: true }).click();

    await panelTabs.getByRole('tab', { name: 'Toolbox', exact: true }).click();
    await dropOnCanvas('right');
    await panelTabs.getByRole('tab', { name: 'Inspector', exact: true }).click();
    await window.getByRole('switch', { name: 'Dynamic binding', exact: true }).click();
    await window.getByLabel('Binding', { exact: true }).fill('$input.text');

    // The floating panel holds the canvas's room, so the wire is drawn with the panel
    // collapsed and the canvas refit to the width it leaves.
    await window.getByRole('button', { name: 'Collapse the designer panel', exact: true }).click();
    await window.getByRole('button', { name: 'Fit View', exact: true }).click();

    // The wire: the first node's text output feeds the binding node's path root. Handles
    // carry their node id and type as data attributes; the node wrapper does not.
    const source = window.locator(
      '.react-flow__handle.source[data-nodeid="echo"][data-handleid="text"]',
    );
    const target = window.locator(
      '.react-flow__handle.target[data-nodeid="echo-2"][data-handleid="text"]',
    );
    // Closing the panel resizes the canvas frame, and the canvas re-fits after the
    // resize. A single quiet poll is not enough — the re-fit can start between readings —
    // so require two consecutive rounds where neither the frame nor the handles move.
    const frame = window.locator('.react-flow');
    let prevFrame = await frame.boundingBox();
    let from = await source.boundingBox();
    let to = await target.boundingBox();
    let settled = 0;
    let attempts = 0;
    while (settled < 2 && attempts < 40) {
      attempts += 1;
      await window.waitForTimeout(250);
      const nextFrame = await frame.boundingBox();
      const nextFrom = await source.boundingBox();
      const nextTo = await target.boundingBox();
      if (moved(prevFrame, nextFrame) || moved(from, nextFrom) || moved(to, nextTo)) {
        settled = 0;
      } else {
        settled += 1;
      }
      prevFrame = nextFrame;
      from = nextFrom;
      to = nextTo;
    }
    if (from === null || to === null) {
      throw new Error('the two handles are not on the canvas');
    }
    // xyflow tracks the connection on pointermove: the drag steps between the handle
    // centres, because a single jump lands the pointer on the target without connecting.
    // Under load a drag can still miss the snap — the canvas re-fit can be in progress,
    // or the move events coalesce — so each attempt re-settles the canvas, re-reads the
    // handles, and pauses between moves. The derived start link is not a wire of the flow.
    const edges = window.locator('.react-flow__edge:not(.designer-derived-edge)');
    let connected = false;
    for (let attempt = 0; attempt < 4 && !connected; attempt += 1) {
      let quiet = 0;
      let polls = 0;
      let lastFrom = await source.boundingBox();
      let lastTo = await target.boundingBox();
      while (quiet < 2 && polls < 20) {
        polls += 1;
        await window.waitForTimeout(200);
        const nextFrom = await source.boundingBox();
        const nextTo = await target.boundingBox();
        quiet = moved(lastFrom, nextFrom) || moved(lastTo, nextTo) ? 0 : quiet + 1;
        lastFrom = nextFrom;
        lastTo = nextTo;
      }
      if (lastFrom === null || lastTo === null) {
        throw new Error('the two handles are not on the canvas');
      }
      const start = {
        x: lastFrom.x + lastFrom.width / 2,
        y: lastFrom.y + lastFrom.height / 2,
      };
      const end = { x: lastTo.x + lastTo.width / 2, y: lastTo.y + lastTo.height / 2 };
      await source.hover();
      await window.mouse.down();
      for (let step = 1; step <= 5; step += 1) {
        await window.mouse.move(
          start.x + ((end.x - start.x) * step) / 5,
          start.y + ((end.y - start.y) * step) / 5,
        );
      }
      await window.mouse.up();
      try {
        await expect(edges).toHaveCount(1, { timeout: 5000 });
        connected = true;
      } catch {
        // The wire missed; the next attempt drags from fresh handle positions.
      }
    }
    expect(connected).toBe(true);

    // Save writes the first revision; the button rests once nothing is left unsaved.
    await window.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(window.getByRole('button', { name: 'Save', exact: true })).toBeDisabled({
      timeout: 10000,
    });

    // Arranging moves the cards and leaves the document as saved.
    const firstCard = window.locator('.react-flow__node[data-id="echo"]');
    const secondCard = window.locator('.react-flow__node[data-id="echo-2"]');
    const arrangeDown = window.getByRole('button', { name: 'Arrange top to bottom', exact: true });
    await arrangeDown.click();
    await expect(arrangeDown).toHaveAttribute('aria-pressed', 'true');
    await expect
      .poll(async () => {
        const upper = await firstCard.boundingBox();
        const lower = await secondCard.boundingBox();
        return upper !== null && lower !== null && lower.y > upper.y + upper.height;
      })
      .toBe(true);
    await window.getByRole('button', { name: 'Arrange left to right', exact: true }).click();
    await expect
      .poll(async () => {
        const left = await firstCard.boundingBox();
        const right = await secondCard.boundingBox();
        return left !== null && right !== null && right.x > left.x + left.width;
      })
      .toBe(true);
    await expect(window.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();

    // Run now awaits the run; the waterfall opens with the whole trace — and the binding
    // node only finishes if the wire landed: its capability id came over that edge.
    await window.getByRole('button', { name: 'Run now', exact: true }).click();
    const trace = window.getByRole('complementary', { name: 'Trace', exact: true });
    await expect(trace).toBeVisible({ timeout: 15000 });
    await expect(trace.getByText('flow.run.started', { exact: true })).toBeVisible();
    await expect(trace.getByText('node.finished', { exact: true })).toHaveCount(2);
    await expect(trace.getByText('flow.run.completed', { exact: true })).toBeVisible();

    // The pencil renames the flow from the list; the row reopens it on the canvas.
    await window.keyboard.press('Escape');
    await window
      .getByRole('list', { name: 'Flows', exact: true })
      .getByRole('button', { name: 'Edit details of Untitled flow', exact: true })
      .click();
    const modal = window.getByRole('dialog', { name: 'Flow details' });
    await modal.getByLabel('Name', { exact: true }).fill('Journey flow');
    await modal.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(modal).toBeHidden();
    await expect(
      window
        .getByRole('list', { name: 'Flows', exact: true })
        .locator('.anvil-list-item-main', { hasText: 'Journey flow' }),
    ).toBeVisible({ timeout: 10000 });
    await window
      .getByRole('list', { name: 'Flows', exact: true })
      .locator('.anvil-list-item-main', { hasText: 'Journey flow' })
      .click();
    await expect(window.getByRole('button', { name: 'Run now', exact: true })).toBeVisible();

    // The selected row reads as selected: an edge and a fill, like the tab bullet.
    // The row's <li> carries both; the aria-current button inside it stays transparent.
    const selectedRow = window
      .getByRole('list', { name: 'Flows', exact: true })
      .locator('.anvil-list-item[data-selected]');
    const treatment = await selectedRow.evaluate((row) => {
      const style = getComputedStyle(row);
      return { border: style.borderTopColor, background: style.backgroundColor };
    });
    expect(treatment.border).toMatch(/^rgb\(/);
    expect(treatment.background).toMatch(/^rgb\(/);

    // The start card is the canvas' only route to the trigger. The panel collapsed for the
    // wire, so it opens again from its button before the inspector tab is read.
    await window.getByRole('button', { name: 'Open the designer panel', exact: true }).click();
    await panelTabs.getByRole('tab', { name: 'Inspector', exact: true }).click();
    const startCard = window.locator('.react-flow__node', {
      has: window.locator('.dv-card.is-start'),
    });
    // Its links are derived, so its dot draws none: a drag from it to a step leaves the links
    // as they were and refuses nothing.
    const links = window.locator('.react-flow__edge');
    const linkCount = await links.count();
    const startDot = await startCard.locator('.dv-port.is-out').first().boundingBox();
    const stepDot = await window
      .locator('.react-flow__node[data-id="echo"] .dv-port.is-in')
      .first()
      .boundingBox();
    if (startDot === null || stepDot === null) throw new Error('a dot is not on screen');
    await window.mouse.move(startDot.x + startDot.width / 2, startDot.y + startDot.height / 2);
    await window.mouse.down();
    await window.mouse.move(stepDot.x + stepDot.width / 2, stepDot.y + stepDot.height / 2, {
      steps: 5,
    });
    await window.mouse.up();
    await expect(window.getByText(/not on the canvas/)).toHaveCount(0);
    await expect(links).toHaveCount(linkCount);
    await startCard.click();
    await expect(window.locator('.dl-inspector-title', { hasText: 'Trigger' })).toBeVisible();
    await expect(window.locator('.designer-trigger-editor')).toBeVisible();
    await expect(
      window.getByText('A manual flow starts only when you run it.', { exact: true }),
    ).toBeVisible();

    // A rename saved while the canvas holds unsaved edits survives the canvas' own save.
    const flowList = window.getByRole('list', { name: 'Flows', exact: true });
    const canvasSave = window.getByRole('button', { name: 'Save', exact: true });
    await window.locator('.react-flow__node[data-id="echo"]').click();
    await window.getByRole('textbox', { name: /^Text/ }).fill('kept edit');
    await window.getByRole('button', { name: 'Apply params', exact: true }).click();
    await expect(canvasSave).toBeEnabled();
    await flowList
      .getByRole('button', { name: 'Edit details of Journey flow', exact: true })
      .click();
    await modal.getByLabel('Name', { exact: true }).fill('Renamed flow');
    await modal.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(modal).toBeHidden();
    const openRow = flowList.locator('[aria-current="true"]');
    await expect(openRow).toContainText('Renamed flow', { timeout: 10000 });

    // A node dragged by hand keeps its spot through the save that remounts the canvas.
    const echoNode = window.locator('.react-flow__node[data-id="echo"]');
    const echoBox = await echoNode.boundingBox();
    if (echoBox === null) throw new Error('the echo node is not on screen');
    const spotBeforeDrag = await echoNode.evaluate((node) => (node as HTMLElement).style.transform);
    await window.mouse.move(echoBox.x + 40, echoBox.y + 14);
    await window.mouse.down();
    await window.mouse.move(echoBox.x + 40, echoBox.y + 104, { steps: 6 });
    await window.mouse.up();
    const draggedSpot = await echoNode.evaluate((node) => (node as HTMLElement).style.transform);
    expect(draggedSpot).not.toBe(spotBeforeDrag);
    await canvasSave.click();
    await expect(canvasSave).toBeDisabled({ timeout: 10000 });
    await expect
      .poll(() => echoNode.evaluate((node) => (node as HTMLElement).style.transform))
      .toBe(draggedSpot);
    await expect(
      flowList.locator('.anvil-list-item-main', { hasText: 'Renamed flow' }),
    ).toBeVisible();
    await expect(
      flowList.locator('.anvil-list-item-main', { hasText: 'Journey flow' }),
    ).toHaveCount(0);

    // New flow wins over the row clicked last: the empty draft stays on the canvas, and the
    // renamed flow's nodes never come back over it.
    await window.getByRole('button', { name: 'New flow', exact: true }).click();
    await expect(openRow).toHaveCount(0);
    await expect(window.locator('.react-flow__node[data-id="echo"]')).toHaveCount(0);
    await window.waitForTimeout(500);
    await expect(openRow).toHaveCount(0);
    await expect(window.locator('.react-flow__node[data-id="echo"]')).toHaveCount(0);
  } finally {
    await app.close();
    rmSync(home, { recursive: true, force: true });
  }
});
