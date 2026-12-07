import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_CRASHED, EXTENSION_APPROVED } from '@anvil/core';
import type { IpcResponse } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startShell } from './shell';
import type { RunningShell } from './shell';

function writeExtensionFixture(directory: string): void {
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, 'anvil.extension.json'),
    JSON.stringify({
      id: 'demo.extension',
      version: '1.0.0',
      api: '^1',
      contributions: { capabilities: ['demo.echo'] },
    }),
  );
  writeFileSync(
    join(directory, 'index.js'),
    `import { defineCapability, defineExtension, z } from '@anvil/sdk';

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
`,
  );
}

const repositoryExtensions = fileURLToPath(new URL('../../extensions', import.meta.url));

describe('startShell', () => {
  let directory: string;
  let firstPartyRoot: string;
  let externalRoot: string;
  let dbPath: string;
  let pushedFacts: IpcResponse<'facts.list'>['facts'];
  let shell: RunningShell | undefined;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-shell-'));
    firstPartyRoot = join(directory, 'first-party');
    externalRoot = join(directory, 'external');
    dbPath = join(directory, 'anvil.db');
    pushedFacts = [];
  });

  afterEach(async () => {
    await shell?.stop();
    shell = undefined;
    rmSync(directory, { recursive: true, force: true });
  });

  const start = async (): Promise<RunningShell> => {
    shell = await startShell({
      dbPath,
      firstPartyRoot,
      externalRoot,
      webhookPort: 0,
      onEvent: (event, payload) => {
        if (event === 'facts.appended' && 'fact' in payload) {
          pushedFacts.push(payload.fact);
        }
      },
    });
    return shell;
  };

  const listExtensions = async (
    running: RunningShell,
  ): Promise<IpcResponse<'extensions.list'>['extensions']> => {
    const listed = (await running.handle('extensions.list', {})) as IpcResponse<'extensions.list'>;
    return listed.extensions;
  };

  it('approves and loads a pending first-party extension at startup', async () => {
    writeExtensionFixture(join(firstPartyRoot, 'demo.extension'));
    const running = await start();

    const extensions = await listExtensions(running);
    expect(extensions).toHaveLength(1);
    expect(extensions[0]?.status).toBe('approved');
    expect(extensions[0]?.loaded).toBe(true);
  });

  it('pushes the facts the startup pass records to the renderer', async () => {
    writeExtensionFixture(join(firstPartyRoot, 'demo.extension'));
    await start();

    expect(pushedFacts.map((fact) => fact.type)).toContain(EXTENSION_APPROVED.type);
    const approval = pushedFacts.find((fact) => fact.type === EXTENSION_APPROVED.type);
    expect(approval?.seq).toBeTypeOf('number');
    expect(approval?.payload).toBeDefined();
  });

  it('leaves an external pending extension pending and unloaded', async () => {
    writeExtensionFixture(join(externalRoot, 'demo.extension'));
    const running = await start();

    const extensions = await listExtensions(running);
    expect(extensions[0]?.status).toBe('pending');
    expect(extensions[0]?.loaded).toBe(false);
  });

  it('loads an approved extension again after a restart', async () => {
    writeExtensionFixture(join(firstPartyRoot, 'demo.extension'));
    const first = await start();
    await first.stop();
    shell = undefined;

    const second = await start();
    const extensions = await listExtensions(second);
    expect(extensions[0]?.status).toBe('approved');
    expect(extensions[0]?.loaded).toBe(true);
  });

  const startAgainstRepository = async (): Promise<RunningShell> => {
    shell = await startShell({
      dbPath,
      firstPartyRoot: repositoryExtensions,
      externalRoot: join(directory, 'external'),
      webhookPort: 0,
      onEvent: () => {},
    });
    return shell;
  };

  it('loads every shipped first-party extension from the repository', async () => {
    const running = await startAgainstRepository();

    const extensions = await listExtensions(running);
    expect(extensions.length).toBeGreaterThan(0);
    for (const entry of extensions) {
      expect(entry.status).toBe('approved');
      expect(entry.loaded).toBe(true);
    }
    expect(extensions.map((entry) => entry.extensionId)).toContain('omlx.provider');
  });

  it('installs the assistant turn flow active at startup', async () => {
    const running = await startAgainstRepository();

    const listed = (await running.handle('flows.list', {})) as IpcResponse<'flows.list'>;
    const turn = listed.flows.find((flow) => flow.flowId === 'agent.turn');
    expect(turn?.status).toBe('active');
  });

  it('installs the sensor intake flow active at startup', async () => {
    const running = await startAgainstRepository();

    const listed = (await running.handle('flows.list', {})) as IpcResponse<'flows.list'>;
    const sensor = listed.flows.find((flow) => flow.flowId === 'sensor.note');
    expect(sensor?.status).toBe('active');
  });

  it('serves the startup facts over facts.list', async () => {
    writeExtensionFixture(join(firstPartyRoot, 'demo.extension'));
    const running = await start();

    const page = (await running.handle('facts.list', {
      types: [EXTENSION_APPROVED.type],
    })) as IpcResponse<'facts.list'>;
    expect(page.facts.length).toBeGreaterThanOrEqual(1);
    for (const fact of page.facts) {
      expect(fact.type).toBe(EXTENSION_APPROVED.type);
    }
    expect(page.hasMore).toBe(false);
  });

  it('records an app.crashed fact under the system source when told of a crash', async () => {
    const running = await start();
    running.recordCrash({ where: 'main', message: 'boom', stack: 'boom\n    at somewhere' });

    const page = (await running.handle('facts.list', {
      types: [APP_CRASHED.type],
    })) as IpcResponse<'facts.list'>;
    expect(page.facts).toHaveLength(1);
    expect(page.facts[0]?.source).toBe('system');
    expect(page.facts[0]?.priority).toBe('critical');
    expect(page.facts[0]?.payload).toMatchObject({ where: 'main', message: 'boom' });
    expect(pushedFacts.map((fact) => fact.type)).toContain(APP_CRASHED.type);
  });
});
