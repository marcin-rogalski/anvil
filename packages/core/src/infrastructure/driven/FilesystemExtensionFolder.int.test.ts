import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ApprovalStorePort } from '../../application/ports/adapters/ApprovalStorePort';
import { FactTypeRegistry } from '../../domain/FactTypeRegistry';
import { SqliteDatabase } from '../SqliteDatabase';
import { FilesystemExtensionFolder } from './FilesystemExtensionFolder';
import { InMemoryCapabilityRegistry } from './InMemoryCapabilityRegistry';
import { InMemoryToolRegistry } from './InMemoryToolRegistry';
import { SqliteApprovalStore } from './SqliteApprovalStore';

const MANIFEST_NAME = 'anvil.extension.json';
const MODULE_NAME = 'index.js';

function manifestText(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'demo.extension',
    version: '1.0.0',
    api: '^1',
    contributions: { capabilities: ['demo.echo'] },
    ...overrides,
  });
}

function moduleText(
  options: { capabilityId?: string; marker?: string; permissions?: string[] } = {},
): string {
  const { capabilityId = 'demo.echo', marker = 'approved', permissions } = options;
  const permissionLine =
    permissions === undefined
      ? ''
      : `  permissions: [${permissions.map((token) => `'${token}'`).join(', ')}],\n`;
  return `import { defineCapability, defineExtension, z } from '@anvil/sdk';

const capability = defineCapability({
  id: '${capabilityId}',
  description: 'A demo capability.',
  input: z.object({ text: z.string() }),
  output: z.object({ text: z.string() }),
${permissionLine}  run: (input) => ({ text: '${marker}: ' + input.text }),
});

export default defineExtension({
  id: 'demo.extension',
  version: '1.0.0',
  api: '^1',
  capabilities: [capability],
});
`;
}

function viewsOnlyModuleText(): string {
  return `import { defineExtension } from '@anvil/sdk';

export default defineExtension({
  id: 'demo.extension',
  version: '1.0.0',
  api: '^1',
  capabilities: [],
});
`;
}

describe('FilesystemExtensionFolder', () => {
  let base: string;
  let db: SqliteDatabase;
  let approvals: SqliteApprovalStore;
  let registry: InMemoryCapabilityRegistry;
  let tools: InMemoryToolRegistry;
  let factTypes: FactTypeRegistry;
  let folder: FilesystemExtensionFolder;

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'anvil-folder-'));
    db = new SqliteDatabase(join(base, 'test.db'));
    approvals = new SqliteApprovalStore(db);
    registry = new InMemoryCapabilityRegistry();
    tools = new InMemoryToolRegistry();
    factTypes = new FactTypeRegistry();
    folder = new FilesystemExtensionFolder({
      approvals,
      capabilityRegistry: registry,
      factTypeRegistry: factTypes,
      toolRegistry: tools,
    });
  });

  afterEach(() => {
    db.close();
    rmSync(base, { recursive: true, force: true });
  });

  function writeExtension(directory: string, manifest: string, module: string): void {
    writeFileSync(join(directory, MANIFEST_NAME), manifest);
    writeFileSync(join(directory, MODULE_NAME), module);
  }

  async function approve(extensionId: string, directory: string): Promise<void> {
    const read = await folder.read({ extensionId, directory });
    if ('reason' in read) {
      throw new Error(`read refused: ${read.reason}`);
    }
    await approvals.save({
      extensionId,
      contentHash: read.contentHash,
      manifestHash: read.manifestHash,
      approvedAt: new Date().toISOString(),
    });
  }

  function caseDirectory(name: string): string {
    return mkdtempSync(join(base, name));
  }

  it('reads the folder bytes and their hashes', async () => {
    const directory = caseDirectory('reads-');
    writeExtension(directory, manifestText(), moduleText());

    const read = await folder.read({ extensionId: 'demo.extension', directory });

    if ('reason' in read) {
      throw new Error(read.reason);
    }
    expect(read.manifest?.id).toBe('demo.extension');
    expect(read.manifestHash).toMatch(/^[0-9a-f]{64}$/);
    expect(read.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses to read a folder that is not there', async () => {
    const read = await folder.read({
      extensionId: 'demo.extension',
      directory: join(base, 'missing'),
    });
    expect(read).toEqual({ reason: 'unreadable' });
  });

  it('refuses to load an unapproved extension and registers nothing', async () => {
    const directory = caseDirectory('unapproved-');
    writeExtension(directory, manifestText(), moduleText());

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'notApproved' });
    expect(registry.get('demo.echo')).toBeUndefined();
    expect(await folder.getLoaded('demo.extension')).toBeUndefined();
  });

  it('loads an approved extension and registers its capabilities', async () => {
    const directory = caseDirectory('loads-');
    writeExtension(directory, manifestText(), moduleText());
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    if (result.status !== 'loaded') {
      throw new Error(result.reason);
    }
    expect(result.definition.id).toBe('demo.extension');
    expect(result.definition.capabilities.map((entry) => entry.descriptor.id)).toEqual([
      'demo.echo',
    ]);
    expect(registry.get('demo.echo')).toBeDefined();
    expect(registry.get('demo.echo')?.extensionId).toBe('demo.extension');
    const loaded = await folder.getLoaded('demo.extension');
    expect(loaded?.directory).toBe(directory);
  });

  it('loads the hashed bytes when the file changes between hash and import', async () => {
    const directory = caseDirectory('midload-');
    writeExtension(directory, manifestText(), moduleText());
    await approve('demo.extension', directory);
    const modulePath = join(directory, MODULE_NAME);
    // The mutation lands while the adapter holds the bytes in memory; an adapter that
    // re-read the path would import the tampered module instead.
    const mutatingApprovals: ApprovalStorePort = {
      async get(extensionId) {
        const record = await approvals.get(extensionId);
        writeFileSync(modulePath, moduleText({ capabilityId: 'demo.tampered' }));
        return record;
      },
      save: (record) => approvals.save(record),
      revoke: (extensionId) => approvals.revoke(extensionId),
    };
    const mutatingFolder = new FilesystemExtensionFolder({
      approvals: mutatingApprovals,
      capabilityRegistry: registry,
      factTypeRegistry: factTypes,
      toolRegistry: tools,
    });

    const result = await mutatingFolder.load({ extensionId: 'demo.extension', directory });

    expect(result.status).toBe('loaded');
    expect(registry.get('demo.echo')).toBeDefined();
    expect(registry.get('demo.tampered')).toBeUndefined();
  });

  it('refuses when the module changed after approval', async () => {
    const directory = caseDirectory('changed-');
    writeExtension(directory, manifestText(), moduleText());
    await approve('demo.extension', directory);
    writeFileSync(join(directory, MODULE_NAME), moduleText({ marker: 'tampered' }));

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'contentChanged' });
  });

  it('refuses when the manifest changed after approval', async () => {
    const directory = caseDirectory('manifest-changed-');
    writeExtension(directory, manifestText(), moduleText());
    await approve('demo.extension', directory);
    writeFileSync(join(directory, MANIFEST_NAME), manifestText({ version: '2.0.0' }));

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'manifestChanged' });
  });

  it('refuses an api range the sdk does not implement', async () => {
    const directory = caseDirectory('api-');
    writeExtension(directory, manifestText({ api: '^2' }), moduleText());
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'apiMismatch' });
  });

  it('refuses a manifest that does not parse', async () => {
    const directory = caseDirectory('bad-manifest-');
    writeExtension(directory, '{ not json', moduleText());

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'manifestInvalid' });
  });

  it('refuses a folder whose manifest id is not the requested one', async () => {
    const directory = caseDirectory('wrong-id-');
    writeExtension(directory, manifestText({ id: 'other.extension' }), moduleText());

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'idMismatch' });
  });

  it('refuses a module whose default export is not a valid definition', async () => {
    const directory = caseDirectory('bad-module-');
    writeExtension(directory, manifestText(), 'export default { id: "demo.extension" };\n');
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'moduleInvalid' });
  });

  it('refuses a module with relative imports — a data url has no base', async () => {
    const directory = caseDirectory('relative-');
    writeExtension(directory, manifestText(), 'import "./helper.js";\nexport default {};\n');
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toMatchObject({ status: 'refused', reason: 'importFailed' });
    expect(result).toHaveProperty('detail');
  });

  it('refuses a capability whose permission the manifest did not grant', async () => {
    const directory = caseDirectory('ungranted-');
    writeExtension(directory, manifestText(), moduleText({ permissions: ['log.emit'] }));
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'permissionsExceeded' });
  });

  it('refuses a module providing a capability the manifest does not declare', async () => {
    const directory = caseDirectory('undeclared-');
    writeExtension(directory, manifestText(), moduleText({ capabilityId: 'demo.other' }));
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'capabilityMismatch' });
  });

  it('refuses a manifest that contributes nothing', async () => {
    const directory = caseDirectory('demo-empty');
    writeExtension(
      directory,
      manifestText({ contributions: { capabilities: [] } }),
      viewsOnlyModuleText(),
    );
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });
    expect(result).toEqual({ status: 'refused', reason: 'noContributions' });
  });

  it('loads a views-only extension and registers no capability', async () => {
    const directory = caseDirectory('demo-views');
    writeExtension(
      directory,
      manifestText({
        contributions: {
          capabilities: [],
          views: [{ id: 'demo.extension.panel', title: 'Demo panel', order: 1 }],
        },
      }),
      viewsOnlyModuleText(),
    );
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });
    expect(result.status).toBe('loaded');
    expect(registry.get('demo.echo')).toBeUndefined();
    const loaded = await folder.getLoaded('demo.extension');
    expect(loaded?.definition.capabilities).toEqual([]);
  });

  it('loads a settings-only extension and registers no capability', async () => {
    const directory = caseDirectory('demo-settings');
    writeExtension(
      directory,
      manifestText({
        contributions: {
          capabilities: [],
          settings: [{ id: 'demo.extension.settings', title: 'Demo settings', order: 1 }],
        },
      }),
      viewsOnlyModuleText(),
    );
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });
    expect(result.status).toBe('loaded');
    const loaded = await folder.getLoaded('demo.extension');
    expect(loaded?.definition.capabilities).toEqual([]);
  });

  it('unloads: deregisters capabilities and forgets the extension', async () => {
    const directory = caseDirectory('unloads-');
    writeExtension(directory, manifestText(), moduleText());
    await approve('demo.extension', directory);
    await folder.load({ extensionId: 'demo.extension', directory });
    tools.register({
      name: 'demo--echo',
      serverId: 'srv-1',
      tool: 'echo',
      trustClass: 'free',
      extensionId: 'demo.extension',
    });
    tools.register({
      name: 'other--echo',
      serverId: 'srv-2',
      tool: 'echo',
      trustClass: 'free',
      extensionId: 'other.extension',
    });

    expect(await folder.unload('demo.extension')).toBe(true);
    expect(registry.get('demo.echo')).toBeUndefined();
    expect(tools.get('demo--echo')).toBeUndefined();
    expect(tools.get('other--echo')).toBeDefined();
    expect(await folder.getLoaded('demo.extension')).toBeUndefined();
    expect(await folder.unload('demo.extension')).toBe(false);
  });

  it('registers the manifest fact types on load and removes them on unload', async () => {
    const directory = caseDirectory('fact-types');
    writeExtension(
      directory,
      manifestText({
        contributions: {
          capabilities: ['demo.echo'],
          factTypes: [{ type: 'demo.answered', description: 'A demo answer was recorded.' }],
        },
      }),
      moduleText(),
    );
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });
    expect(result.status).toBe('loaded');
    expect(factTypes.get('demo.answered')).toEqual({
      type: 'demo.answered',
      description: 'A demo answer was recorded.',
      defaultPriority: 'normal',
    });

    expect(await folder.unload('demo.extension')).toBe(true);
    expect(factTypes.get('demo.answered')).toBeUndefined();
  });

  it('refuses a manifest declaring a taken fact type and registers nothing', async () => {
    const directory = caseDirectory('fact-type-taken');
    factTypes.register({ type: 'demo.answered', description: 'Taken.', defaultPriority: 'normal' });
    writeExtension(
      directory,
      manifestText({
        contributions: {
          capabilities: ['demo.echo'],
          factTypes: [{ type: 'demo.answered', description: 'A demo answer was recorded.' }],
        },
      }),
      moduleText(),
    );
    await approve('demo.extension', directory);

    const result = await folder.load({ extensionId: 'demo.extension', directory });

    expect(result).toEqual({ status: 'refused', reason: 'duplicateFactType' });
    expect(registry.get('demo.echo')).toBeUndefined();
    expect(await folder.getLoaded('demo.extension')).toBeUndefined();
  });

  it('refuses to load the same extension twice', async () => {
    const directory = caseDirectory('twice-');
    writeExtension(directory, manifestText(), moduleText());
    await approve('demo.extension', directory);
    await folder.load({ extensionId: 'demo.extension', directory });

    const second = await folder.load({ extensionId: 'demo.extension', directory });

    expect(second).toEqual({ status: 'refused', reason: 'duplicateCapability' });
  });
});
