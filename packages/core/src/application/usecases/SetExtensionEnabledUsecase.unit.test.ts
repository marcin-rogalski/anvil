import { describe, expect, it, vi } from 'vitest';
import type { ApprovalStorePort } from '../ports/adapters/ApprovalStorePort';
import type { ExtensionEnabledStorePort } from '../ports/adapters/ExtensionEnabledStorePort';
import type {
  ExtensionFolderPort,
  FolderLoadResult,
  LoadedExtension,
} from '../ports/adapters/ExtensionFolderPort';
import type { DeactivateExtensionPort } from '../ports/usecases/DeactivateExtensionPort';
import type { EventBus } from '../services/EventBus';
import { SetExtensionEnabledUsecase } from './SetExtensionEnabledUsecase';

const approval = {
  extensionId: 'demo.extension',
  contentHash: 'hash',
  manifestHash: 'hash',
  approvedAt: '2026-12-07T07:44:18.204Z',
};

const loaded: LoadedExtension = {
  extensionId: 'demo.extension',
  directory: '/extensions/demo',
  definition: {
    id: 'demo.extension',
    version: '1.0.0',
    api: '^1',
    permissions: [],
    settings: undefined,
    capabilities: [{ descriptor: { id: 'demo.echo' } }],
  } as unknown as LoadedExtension['definition'],
  flows: [],
  factTypes: [],
  tools: [],
};

function buildUsecase(overrides: {
  approvals?: Partial<ApprovalStorePort>;
  folder?: Partial<ExtensionFolderPort>;
  enabled?: Partial<ExtensionEnabledStorePort>;
  deactivate?: Partial<DeactivateExtensionPort>;
}) {
  const enabled = {
    get: vi.fn(async () => true),
    save: vi.fn(async () => {}),
    ...overrides.enabled,
  };
  const bus = { emit: vi.fn(async () => {}) };
  return {
    usecase: new SetExtensionEnabledUsecase({
      folder: {
        getLoaded: vi.fn(async () => undefined),
        load: vi.fn(async () => ({ status: 'loaded', definition: loaded.definition })),
        ...overrides.folder,
      } as unknown as ExtensionFolderPort,
      approvals: {
        get: vi.fn(async () => approval),
        ...overrides.approvals,
      } as unknown as ApprovalStorePort,
      enabled: enabled as unknown as ExtensionEnabledStorePort,
      deactivate: {
        deactivateExtension: vi.fn(async () => ({ status: 'deactivated', wasLoaded: true })),
        ...overrides.deactivate,
      } as unknown as DeactivateExtensionPort,
      bus: bus as unknown as EventBus,
    }),
    enabled,
    bus,
  };
}

describe('SetExtensionEnabledUsecase', () => {
  it('refuses an extension that is not approved and saves nothing', async () => {
    const { usecase, enabled } = buildUsecase({
      approvals: { get: vi.fn(async () => undefined) },
    });
    const result = await usecase.setExtensionEnabled({
      extensionId: 'demo.extension',
      directory: '/extensions/demo',
      enabled: false,
      traceId: 'trace-1',
    });
    expect(result).toEqual({ status: 'rejected', reason: 'notApproved' });
    expect(enabled.save).not.toHaveBeenCalled();
  });

  it('switching off unloads the code and keeps the approval', async () => {
    const { usecase, enabled, bus } = buildUsecase({});
    const result = await usecase.setExtensionEnabled({
      extensionId: 'demo.extension',
      directory: '/extensions/demo',
      enabled: false,
      traceId: 'trace-1',
    });
    expect(result).toEqual({ status: 'disabled', wasLoaded: true });
    expect(enabled.save).toHaveBeenCalledWith('demo.extension', false);
    expect(bus.emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'extension.disabled' }));
  });

  it('switching on loads the code again when it is not loaded', async () => {
    const folder = { getLoaded: vi.fn(async () => undefined) };
    const { usecase, enabled, bus } = buildUsecase({ folder });
    const result = await usecase.setExtensionEnabled({
      extensionId: 'demo.extension',
      directory: '/extensions/demo',
      enabled: true,
      traceId: 'trace-1',
    });
    expect(result).toEqual({ status: 'enabled', wasLoaded: true });
    expect(enabled.save).toHaveBeenCalledWith('demo.extension', true);
    expect(folder.getLoaded).toHaveBeenCalledWith('demo.extension');
    expect(bus.emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'extension.loaded' }));
    expect(bus.emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'extension.enabled' }));
  });

  it('switching on an extension that is already loaded loads nothing', async () => {
    const folder = { getLoaded: vi.fn(async () => loaded) };
    const { usecase, bus } = buildUsecase({ folder });
    const result = await usecase.setExtensionEnabled({
      extensionId: 'demo.extension',
      directory: '/extensions/demo',
      enabled: true,
      traceId: 'trace-1',
    });
    expect(result).toEqual({ status: 'enabled', wasLoaded: true });
    expect(bus.emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'extension.loaded' }),
    );
  });

  it('refuses with the load refusal when the folder no longer loads', async () => {
    const { usecase } = buildUsecase({
      folder: {
        getLoaded: vi.fn(async () => undefined),
        load: vi.fn(
          async (): Promise<FolderLoadResult> => ({
            status: 'refused',
            reason: 'apiMismatch',
          }),
        ),
      },
    });
    const result = await usecase.setExtensionEnabled({
      extensionId: 'demo.extension',
      directory: '/extensions/demo',
      enabled: true,
      traceId: 'trace-1',
    });
    expect(result).toEqual({ status: 'rejected', reason: 'apiMismatch' });
  });
});
