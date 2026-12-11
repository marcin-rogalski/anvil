import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, _electron as electron } from '@playwright/test';
import type { ElectronApplication } from '@playwright/test';
import type { Flow } from '@anvil/sdk';
import { seedProposedFlow } from './seedProposedFlow';
import { filterLogByType, openInspectorView } from './inspector';
import { openSurface } from './surface';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const repoExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));

const proposalFlow: Flow = {
  id: 'demo.e2e-flow',
  name: 'E2E proposal flow',
  trigger: { kind: 'manual' },
  nodes: [{ id: 'step', capability: 'demo.echo' }],
  edges: [],
};

interface SeededApp {
  readonly app: ElectronApplication;
  readonly home: string;
  readonly dbPath: string;
}

// The first-party root is the repository's extensions/, so the inspector carries the Approvals
// view; the proposal itself arrives the way an agent's does — through the v1 agent
// surface, over the real gate, against the database the app migrated.
const launchAndPropose = async (revisionId: string): Promise<SeededApp> => {
  const home = mkdtempSync(join(tmpdir(), 'anvil-approvals-'));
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
    // The Settings tab exists only once startShell finished, so seeding here cannot
    // race the startup writes that created the schema.
    await expect(window.getByRole('tab', { name: 'Settings', exact: true })).toBeVisible({
      timeout: 15000,
    });
    seedProposedFlow(dbPath, revisionId, proposalFlow);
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
        revisionId,
        '--agent',
        'e2e-agent',
      ],
      { cwd: repoRoot, stdio: 'pipe', encoding: 'utf8' },
    );
    if (!stdout.includes('"status": "pending"')) {
      throw new Error(`the agent surface did not propose: ${stdout}`);
    }
    return { app, home, dbPath };
  } catch (error) {
    await app.close();
    rmSync(home, { recursive: true, force: true });
    throw error;
  }
};

const closeApp = async (seeded: SeededApp): Promise<void> => {
  await seeded.app.close();
  rmSync(seeded.home, { recursive: true, force: true });
};

test('a proposed activation waits for the human and runs on approve', async () => {
  const seeded = await launchAndPropose('rev-e2e-approve');
  try {
    const window = await seeded.app.firstWindow();
    await openInspectorView(window, 'Approvals');
    // The proposal on the queue: what is proposed, and by whom.
    const queue = window.getByRole('tabpanel', { name: 'Approvals', exact: true });
    await expect(queue.getByText('demo.e2e-flow', { exact: true })).toBeVisible();
    await expect(queue.getByText('e2e-agent', { exact: true })).toBeVisible();

    // Nothing has run yet: the decision is the only door.
    await openInspectorView(window, 'Log explorer');
    await filterLogByType(window, 'flow.activated');
    await expect(window.getByText('flow.activated', { exact: true })).toHaveCount(0);

    await openInspectorView(window, 'Approvals');
    // The diff: the proposal against the document the engine runs — none exists yet.
    await window.getByRole('button', { name: 'Diff', exact: true }).click();
    const dialog = window.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText('No active revision yet — approving makes this flow live.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(dialog.getByText('step · demo.echo', { exact: true })).toBeVisible();
    await window.keyboard.press('Escape');

    // Approve: the proposal executes and the queue empties.
    await window.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(window.getByText('No pending approvals', { exact: true })).toBeVisible();

    // The execution is the log's: the decision and the activation, as facts. The log's
    // first page holds the oldest hundred, so each fact gets the type filter.
    await openInspectorView(window, 'Log explorer');
    await filterLogByType(window, 'approval.approved');
    await expect(window.getByText('approval.approved', { exact: true }).first()).toBeVisible();
    await filterLogByType(window, 'flow.activated');
    await expect(window.getByText('flow.activated', { exact: true }).first()).toBeVisible();
  } finally {
    await closeApp(seeded);
  }
});

test('a rejected proposal stays inert: nothing runs, the queue empties', async () => {
  const seeded = await launchAndPropose('rev-e2e-reject');
  try {
    const window = await seeded.app.firstWindow();
    await openInspectorView(window, 'Approvals');
    await window.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(window.getByText('No pending approvals', { exact: true })).toBeVisible();

    // The head never moved: the flow designer still lists the flow as proposed.
    await openSurface(window, 'Flow designer');
    // The seed wrote the flow behind the app's back, recording no fact the list listens for.
    await window.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(
      window
        .getByRole('list', { name: 'Flows', exact: true })
        .getByText('proposed', { exact: true }),
    ).toBeVisible();

    // The decision is a fact; the activation never happened.
    await openInspectorView(window, 'Log explorer');
    await filterLogByType(window, 'approval.rejected');
    await expect(window.getByText('approval.rejected', { exact: true }).first()).toBeVisible();
    await filterLogByType(window, 'flow.activated');
    await expect(window.getByText('flow.activated', { exact: true })).toHaveCount(0);
  } finally {
    await closeApp(seeded);
  }
});

test('a waiting approval prompts over the surface and is decided from the prompt', async () => {
  const seeded = await launchAndPropose('rev-e2e-prompt');
  try {
    const window = await seeded.app.firstWindow();
    // The test agent writes from its own process, past the app's bus: reload to list it.
    await window.reload();
    const prompt = window
      .getByRole('status')
      .filter({ hasText: 'An agent is waiting for your decision' });
    await expect(prompt).toContainText(
      'e2e-agent wants to save and activate the flow “demo.e2e-flow”.',
    );
    const indicator = window.getByRole('button', { name: '1 approval is waiting', exact: true });
    await expect(indicator).toBeVisible();
    await expect(
      window.locator('.shell-footer-system').getByText('1 waiting for approval', { exact: true }),
    ).toBeVisible();

    await prompt.getByRole('button', { name: 'Review the request', exact: true }).click();
    const dialog = window.getByRole('dialog', {
      name: 'Save the flow “demo.e2e-flow”?',
      exact: true,
    });
    await dialog.getByRole('button', { name: 'Approve and activate', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(prompt).toBeHidden();
    await expect(indicator).toBeHidden();

    await openInspectorView(window, 'Log explorer');
    await filterLogByType(window, 'flow.activated');
    await expect(window.getByText('flow.activated', { exact: true }).first()).toBeVisible();
  } finally {
    await closeApp(seeded);
  }
});
