import { describe, expect, it } from 'vitest';
import manifest from '../anvil.extension.json';
import extension, { settingsSchema } from '../index.js';
import { mcpClientView } from './view';

const HTTP = {
  id: 'srv-2',
  name: 'Remote',
  transport: 'http',
  url: 'http://127.0.0.1:8099/mcp',
  headers: { Authorization: 'Bearer token' },
  enabled: true,
  class: 'free',
};

describe('the mcp client extension', () => {
  it('declares one extension id in the manifest and the module', () => {
    expect(manifest.id).toBe(extension.id);
    expect(manifest.id).toBe('mcp.client');
  });

  it('registers no capabilities until the client backend lands', () => {
    expect(extension.capabilities).toEqual([]);
    expect(manifest.contributions.capabilities).toEqual([]);
  });

  it('pairs the settings contribution with the bundled panel', () => {
    expect(manifest.contributions.settings.map((entry) => entry.id)).toEqual([
      'mcp.client.settings',
    ]);
    expect(mcpClientView.settings?.id).toBe('mcp.client.settings');
    expect(typeof mcpClientView.component).toBe('function');
  });

  it('accepts a stdio entry and fills in what the entry leaves out', () => {
    const parsed = settingsSchema.parse({
      servers: [{ id: 'a', name: 'A', transport: 'stdio', command: 'npx' }],
    });
    expect(parsed.servers[0]).toMatchObject({
      args: [],
      env: {},
      enabled: true,
      class: 'gated',
    });
  });

  it('accepts an http entry with its headers', () => {
    const parsed = settingsSchema.parse({ servers: [HTTP] });
    expect(parsed.servers[0]).toMatchObject({ transport: 'http', url: HTTP.url });
  });

  it('defaults the server list to empty', () => {
    expect(settingsSchema.parse({}).servers).toEqual([]);
  });

  it('rejects an entry the history could not carry', () => {
    const bad = [
      { id: 'a', name: 'A', transport: 'stdio', command: '' },
      { id: 'b', name: 'B', transport: 'http', url: 'not a url' },
      { id: 'c', name: 'C', transport: 'websocket', command: 'npx' },
      { id: 'd', name: 'D', transport: 'stdio', command: 'npx', class: 'sometimes' },
    ];
    for (const entry of bad) {
      expect(() => settingsSchema.parse({ servers: [entry] })).toThrow();
    }
  });
});
