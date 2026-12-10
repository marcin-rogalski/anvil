import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_CRASHED, APP_STARTED, EXTENSION_APPROVED, EXTENSION_LOADED } from '@anvil/core';
import type { IpcEventPayload, IpcResponse } from '@anvil/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  run: (input, ctx) => {
    ctx.feedViews({ key: 'echoed', data: input });
    return input;
  },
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
  let viewFeeds: IpcEventPayload<'views.fed'>[];
  let shell: RunningShell | undefined;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'anvil-shell-'));
    firstPartyRoot = join(directory, 'first-party');
    externalRoot = join(directory, 'external');
    dbPath = join(directory, 'anvil.db');
    pushedFacts = [];
    viewFeeds = [];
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
        if (event === 'views.fed' && 'key' in payload) viewFeeds.push(payload);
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

  it('pushes a view feed to the renderer stamped with the feeding extension', async () => {
    writeExtensionFixture(join(firstPartyRoot, 'demo.extension'));
    const running = await start();

    await running.handle('capabilities.invoke', {
      capabilityId: 'demo.echo',
      input: { text: 'hello' },
    });

    expect(viewFeeds).toEqual([
      { extensionId: 'demo.extension', key: 'echoed', data: { text: 'hello' } },
    ]);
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
    // The approval pass loaded it once and the warm start reloads it; the directory
    // hears the declared tools from the second fact like the first.
    const loaded = pushedFacts.filter(
      (fact) =>
        fact.type === EXTENSION_LOADED.type &&
        (fact.payload as { extensionId?: string }).extensionId === 'demo.extension',
    );
    expect(loaded).toHaveLength(2);
  });

  it('leaves a switched-off extension unloaded across a restart', async () => {
    writeExtensionFixture(join(firstPartyRoot, 'demo.extension'));
    const first = await start();
    await first.handle('extensions.set-enabled', {
      extensionId: 'demo.extension',
      directory: join(firstPartyRoot, 'demo.extension'),
      enabled: false,
    });
    await first.stop();
    shell = undefined;

    const second = await start();
    const extensions = await listExtensions(second);
    expect(extensions[0]?.enabled).toBe(false);
    expect(extensions[0]?.loaded).toBe(false);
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
    expect(extensions.map((entry) => entry.extensionId)).toContain('anvil.chat-ui');
  });

  it('installs the shipped chat flows active at startup', async () => {
    const running = await startAgainstRepository();

    const listed = (await running.handle('flows.list', {})) as IpcResponse<'flows.list'>;
    const sessions = listed.flows.find((flow) => flow.flowId === 'chat.sessions');
    expect(sessions?.status).toBe('active');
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

  it('records app.started once at startup, after the extension flows are active', async () => {
    writeExtensionFixture(join(firstPartyRoot, 'demo.extension'));
    const running = await start();

    const page = (await running.handle('facts.list', {
      types: [APP_STARTED.type],
    })) as IpcResponse<'facts.list'>;
    expect(page.facts).toHaveLength(1);
    expect(page.facts[0]?.source).toBe('system');
    expect(pushedFacts.map((fact) => fact.type)).toContain(APP_STARTED.type);
  });

  describe('the listener port', () => {
    const holders: ReturnType<typeof createServer>[] = [];

    const bindLoopbackPort = async (): Promise<number> => {
      const server = createServer();
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      holders.push(server);
      const address = server.address();
      if (address === null || typeof address === 'string') throw new Error('no port bound');
      return address.port;
    };

    const releasePort = async (port: number): Promise<void> => {
      const held = holders.find((server) => {
        const address = server.address();
        return address !== null && typeof address !== 'string' && address.port === port;
      });
      await new Promise<void>((resolve) => held?.close(() => resolve()));
    };

    afterEach(async () => {
      await Promise.all(
        holders
          .splice(0)
          .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
      );
    });

    const readStatus = async (running: RunningShell): Promise<IpcResponse<'system.status'>> =>
      (await running.handle('system.status', {})) as IpcResponse<'system.status'>;

    it('starts with the listener stopped when the stored port is busy', async () => {
      const busyPort = await bindLoopbackPort();
      const first = await start();
      await first.handle('preferences.save', { changes: { listenerPort: busyPort } });
      await first.stop();
      shell = undefined;
      const statusEvents: IpcEventPayload<'system.statusChanged'>[] = [];
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const started = await startShell({
          dbPath,
          firstPartyRoot,
          externalRoot,
          onEvent: (event, payload) => {
            if (event === 'system.statusChanged') {
              statusEvents.push(payload as IpcEventPayload<'system.statusChanged'>);
            }
          },
        });
        shell = started;

        expect(await readStatus(started)).toEqual({
          state: 'stopped',
          port: null,
          requestedPort: busyPort,
          isPortOverridden: false,
          mcpAddress: null,
        });

        const freePort = await bindLoopbackPort();
        await releasePort(freePort);
        await started.handle('preferences.save', { changes: { listenerPort: freePort } });
        await vi.waitFor(async () => expect((await readStatus(started)).state).toBe('listening'));
        expect(await readStatus(started)).toEqual({
          state: 'listening',
          port: freePort,
          requestedPort: freePort,
          isPortOverridden: false,
          mcpAddress: `http://127.0.0.1:${freePort}/mcp`,
        });
        expect(statusEvents.at(-1)?.mcpAddress).toBe(`http://127.0.0.1:${freePort}/mcp`);
      } finally {
        logged.mockRestore();
      }
    });

    it('lets the environment port win over the stored one', async () => {
      const running = await start();
      const status = await readStatus(running);

      expect(status.isPortOverridden).toBe(true);
      expect(status.state).toBe('listening');
      expect(status.port).toBeGreaterThan(0);
      expect(status.requestedPort).toBe(0);
      expect(status.mcpAddress).toBe(`http://127.0.0.1:${status.port}/mcp`);
    });
  });
});
