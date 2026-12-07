import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { defineCapability } from './Capability';
import { defineExtension, extensionManifestSchema, SDK_API_CONTRACT } from './Extension';

const echo = defineCapability({
  id: 'demo.echo',
  description: 'Echoes the input text.',
  input: z.object({ text: z.string() }),
  output: z.object({ echoed: z.string() }),
  run: (input) => ({ echoed: input.text }),
});

const definition = {
  id: 'demo.provider',
  version: '1.0.0',
  api: '^1',
  capabilities: [echo],
};

describe('defineExtension', () => {
  it('normalises a valid definition with defaults', () => {
    const extension = defineExtension(definition);
    expect(extension.id).toBe('demo.provider');
    expect(extension.permissions).toEqual([]);
    expect(extension.settings).toBeUndefined();
    expect(extension.capabilities).toHaveLength(1);
  });

  it('rejects an id that is not namespaced', () => {
    expect(() => defineExtension({ ...definition, id: 'provider' })).toThrow(/invalid id/);
  });

  it('rejects a version that is not semver', () => {
    expect(() => defineExtension({ ...definition, version: '1.0' })).toThrow(/not semver/);
  });

  it('rejects an api range that is not a caret major', () => {
    expect(() => defineExtension({ ...definition, api: '1' })).toThrow(/caret range/);
    expect(() => defineExtension({ ...definition, api: '^x' })).toThrow(/caret range/);
  });

  it('rejects an unknown permission token', () => {
    expect(() =>
      defineExtension({ ...definition, permissions: ['net.world' as 'net.local'] }),
    ).toThrow(/unknown permission/);
  });

  it('rejects settings that are not a zod schema', () => {
    expect(() => defineExtension({ ...definition, settings: { baseUrl: 'x' } as never })).toThrow(
      /settings must be a zod schema/,
    );
  });

  it('accepts a settings zod schema', () => {
    const settings = z.object({ baseUrl: z.string().url() });
    expect(defineExtension({ ...definition, settings }).settings).toBe(settings);
  });

  it('accepts a definition without capabilities; the loader judges contributions', () => {
    const extension = defineExtension({ ...definition, capabilities: [] });
    expect(extension.capabilities).toEqual([]);
  });

  it('rejects a capability that is not a registered capability', () => {
    expect(() =>
      defineExtension({ ...definition, capabilities: [{ id: 'demo.ghost' } as never] }),
    ).toThrow(/defineCapability/);
  });
});

describe('extensionManifestSchema', () => {
  const manifest = {
    id: 'demo.provider',
    version: '1.0.0',
    api: SDK_API_CONTRACT,
    permissions: ['net.local'],
    contributions: {
      capabilities: ['demo.echo'],
      views: [{ id: 'demo.chat', title: 'Chat', order: 1 }],
      settings: [{ id: 'demo.chat.settings', title: 'Chat', order: 4 }],
      flows: [
        {
          id: 'demo.flow',
          name: 'Demo flow',
          trigger: { kind: 'manual' },
          nodes: [{ id: 'echo', capability: 'demo.echo' }],
          edges: [],
        },
      ],
      factTypes: [
        { type: 'demo.answered', description: 'An answer was produced.', defaultPriority: 'low' },
      ],
    },
  };

  it('parses a full manifest', () => {
    const parsed = extensionManifestSchema.parse(manifest);
    expect(parsed.contributions.capabilities).toEqual(['demo.echo']);
    expect(parsed.contributions.views?.[0]).toEqual({
      id: 'demo.chat',
      title: 'Chat',
      order: 1,
      region: 'workspace',
    });
    expect(parsed.contributions.settings?.[0]).toEqual({
      id: 'demo.chat.settings',
      title: 'Chat',
      order: 4,
    });
    expect(parsed.contributions.flows?.[0]?.id).toBe('demo.flow');
    expect(parsed.contributions.factTypes?.[0]?.type).toBe('demo.answered');
  });

  it('accepts a manifest without the optional contributions', () => {
    const parsed = extensionManifestSchema.parse({
      id: 'demo.provider',
      version: '1.0.0',
      api: '^1',
      contributions: { capabilities: ['demo.echo'] },
    });
    expect(parsed.permissions).toBeUndefined();
    expect(parsed.contributions.flows).toBeUndefined();
  });

  it('rejects an api range the sdk contract pattern refuses', () => {
    expect(extensionManifestSchema.safeParse({ ...manifest, api: '>=1' }).success).toBe(false);
  });

  it('rejects flows that are not flow documents', () => {
    const broken = {
      ...manifest,
      contributions: { ...manifest.contributions, flows: [{ id: 'not-a-flow' }] },
    };
    expect(extensionManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects a view contribution without an order', () => {
    const broken = {
      ...manifest,
      contributions: { ...manifest.contributions, views: [{ id: 'demo.chat', title: 'Chat' }] },
    };
    expect(extensionManifestSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects a capability id that is not namespaced', () => {
    expect(extensionManifestSchema.safeParse({ ...manifest, id: 'provider' }).success).toBe(false);
  });
});
