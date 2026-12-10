import type { PermissionToken, RegisteredCapability } from '@anvil/sdk';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Fact } from '../../domain/Fact';
import { InvokeCapabilityUsecase } from './InvokeCapabilityUsecase';

const capability = (
  id: string,
  permissions: readonly ('net.local' | 'log.emit')[],
  run: RegisteredCapability['run'],
): RegisteredCapability => ({
  descriptor: {
    id,
    description: id,
    inputSchema: z.unknown(),
    outputSchema: z.unknown(),
    permissions,
  },
  run,
  provides: [],
  consumes: [],
});

function compose(...capabilities: RegisteredCapability[]): InvokeCapabilityUsecase {
  const registry = new Map(capabilities.map((one) => [one.descriptor.id, one]));
  const deps = {
    registry: {
      register: (one: RegisteredCapability) => registry.set(one.descriptor.id, one),
      unregister: (id: string) => registry.delete(id),
      get: (id: string) => registry.get(id),
      list: () => [...registry.values()],
    },
    bus: {
      emit: async () => ({ status: 'recorded', fact: { id: 'fact', seq: 1 } }),
      broadcast: () => undefined,
    },
    streams: {},
    eventLog: { query: async () => [], search: async () => [] },
    settings: { getExtensionSettings: async () => ({ status: 'refused', reason: 'none' }) },
    approvals: {},
    tools: {},
  };
  return new InvokeCapabilityUsecase(
    deps as unknown as ConstructorParameters<typeof InvokeCapabilityUsecase>[0],
  );
}

const invoke = (
  usecase: InvokeCapabilityUsecase,
  capabilityId: string,
  granted: readonly PermissionToken[],
) =>
  usecase.invokeCapability({
    capabilityId,
    input: {},
    traceId: 'trace',
    grantedPermissions: granted,
  });

describe('InvokeCapabilityUsecase', () => {
  it('runs another capability through the door and takes its output', async () => {
    const inner = capability('test.inner', [], () => ({ value: 42 }));
    const outer = capability('test.outer', [], (_input, ctx) =>
      ctx.invokeCapability({ capabilityId: 'test.inner', input: {} }),
    );
    const result = await invoke(compose(inner, outer), 'test.outer', []);
    expect(result).toEqual({
      status: 'invoked',
      output: { status: 'invoked', output: { value: 42 } },
    });
  });

  it('answers a nested call to an unknown capability as a rejection, never a throw', async () => {
    const outer = capability('test.outer', [], (_input, ctx) =>
      ctx.invokeCapability({ capabilityId: 'test.missing', input: {} }),
    );
    const result = await invoke(compose(outer), 'test.outer', []);
    expect(result).toEqual({
      status: 'invoked',
      output: { status: 'rejected', reason: 'unknownCapability' },
    });
  });

  it('carries the grants of the caller into the nested call, and no more', async () => {
    const inner = capability('test.inner', ['net.local'], () => ({ ok: true }));
    const outer = capability('test.outer', [], (_input, ctx) =>
      ctx.invokeCapability({ capabilityId: 'test.inner', input: {} }),
    );
    const usecase = compose(inner, outer);
    const granted = await invoke(usecase, 'test.outer', ['net.local']);
    expect(granted).toEqual({
      status: 'invoked',
      output: { status: 'invoked', output: { ok: true } },
    });
    const withheld = await invoke(usecase, 'test.outer', []);
    expect(withheld).toEqual({
      status: 'invoked',
      output: { status: 'rejected', reason: 'missingPermission' },
    });
  });

  it('carries the trigger fact into the nested call', async () => {
    let seen: unknown;
    const inner = capability('test.inner', [], (_input, ctx) => {
      seen = ctx.triggerFact;
      return { ok: true };
    });
    const outer = capability('test.outer', [], (_input, ctx) =>
      ctx.invokeCapability({ capabilityId: 'test.inner', input: {} }),
    );
    const triggerFact = {
      id: 'f-1',
      seq: 1,
      time: '2026-12-10T00:00:00.000Z',
      type: 'session.toolCalls',
      source: 'sessions',
      traceId: 'trace',
      spanId: '',
      parentSpanId: '',
      priority: 'normal',
      payload: { calls: [] },
    } as unknown as Fact;
    const result = await compose(inner, outer).invokeCapability({
      capabilityId: 'test.outer',
      input: {},
      traceId: 'trace',
      grantedPermissions: [],
      triggerFact,
    });
    expect(result.status).toBe('invoked');
    expect(seen).toMatchObject({ type: 'session.toolCalls', payload: { calls: [] } });
  });
});
