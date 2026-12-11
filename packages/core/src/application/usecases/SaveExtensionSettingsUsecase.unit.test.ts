import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ExtensionFolderPort } from '../ports/adapters/ExtensionFolderPort';
import type { SettingsStorePort } from '../ports/adapters/SettingsStorePort';
import type { ApprovalGateService } from '../services/ApprovalGateService';
import type { EventBus } from '../services/EventBus';
import { SaveExtensionSettingsUsecase } from './SaveExtensionSettingsUsecase';

const loaded = {
  extensionId: 'mcp.client',
  directory: '/tmp/mcp',
  definition: { settings: z.object({ baseUrl: z.string() }) },
  flows: [],
  factTypes: [],
  tools: [],
};

function compose(options: { getLoaded?: unknown; route?: unknown; propose?: unknown } = {}) {
  const saved: [string, unknown][] = [];
  const emitted: { type: string; payload: unknown }[] = [];
  const usecase = new SaveExtensionSettingsUsecase({
    folder: {
      getLoaded: async () => options.getLoaded,
    } as unknown as ExtensionFolderPort,
    settings: {
      save: async (extensionId: string, values: unknown) => {
        saved.push([extensionId, values]);
      },
    } as unknown as SettingsStorePort,
    gate: {
      route: async () => options.route ?? { action: 'execute' },
      propose: async () => options.propose,
    } as unknown as ApprovalGateService,
    bus: {
      emit: async (fact: { type: string; payload: unknown }) => {
        emitted.push(fact);
        return { status: 'recorded' };
      },
    } as unknown as EventBus,
  });
  return { usecase, saved, emitted };
}

describe('SaveExtensionSettingsUsecase', () => {
  it('saves the settings and records a fact that names the extension only', async () => {
    const { usecase, saved, emitted } = compose({ getLoaded: loaded });
    const result = await usecase.saveExtensionSettings({
      extensionId: 'mcp.client',
      values: { baseUrl: 'http://localhost:1' },
      traceId: 't-1',
    });
    expect(result).toEqual({ status: 'saved' });
    expect(saved).toEqual([['mcp.client', { baseUrl: 'http://localhost:1' }]]);
    expect(emitted).toEqual([
      {
        type: 'extension.settings.saved',
        source: 'extension',
        traceId: 't-1',
        payload: { extensionId: 'mcp.client' },
      },
    ]);
  });

  it('proposes instead of saving when the gate routes to propose', async () => {
    const { usecase, saved, emitted } = compose({
      getLoaded: loaded,
      route: { action: 'propose', operationClass: 'gated' },
      propose: { id: 'ap-1', expiresAt: '2026-12-11T00:00:00.000Z' },
    });
    const result = await usecase.saveExtensionSettings({
      extensionId: 'mcp.client',
      values: { baseUrl: 'http://localhost:1' },
      origin: { kind: 'agent', agentId: 'anvil.context' },
    });
    expect(result).toEqual({
      status: 'pending',
      approvalId: 'ap-1',
      expiresAt: '2026-12-11T00:00:00.000Z',
    });
    expect(saved).toEqual([]);
    expect(emitted).toEqual([]);
  });

  it('rejects an extension that is not loaded and records nothing', async () => {
    const { usecase, saved, emitted } = compose({ getLoaded: undefined });
    const result = await usecase.saveExtensionSettings({
      extensionId: 'mcp.client',
      values: { baseUrl: 'http://localhost:1' },
    });
    expect(result).toEqual({ status: 'rejected', reason: 'notLoaded' });
    expect(saved).toEqual([]);
    expect(emitted).toEqual([]);
  });
});
