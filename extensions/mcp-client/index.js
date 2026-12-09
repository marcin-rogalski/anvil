import { defineExtension, z } from '@anvil/sdk';

// External MCP servers, one entry each. Credentials in env and headers are stored like
// any other setting and never shown in the list; the trust class gates the model's calls.

const serverEntrySchema = z.discriminatedUnion('transport', [
  z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    transport: z.literal('stdio'),
    command: z.string().min(1),
    args: z.array(z.string()).default([]),
    env: z.record(z.string(), z.string()).default({}),
    enabled: z.boolean().default(true),
    class: z.enum(['free', 'gated']).default('gated'),
  }),
  z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    transport: z.literal('http'),
    url: z.url(),
    headers: z.record(z.string(), z.string()).default({}),
    enabled: z.boolean().default(true),
    class: z.enum(['free', 'gated']).default('gated'),
  }),
]);

export const settingsSchema = z.object({
  servers: z.array(serverEntrySchema).default([]),
});

// No capabilities yet: the extension's first contribution is its settings section, which
// manages the server entries. The client itself lands with the backend task.
export default defineExtension({
  id: 'mcp.client',
  version: '1.0.0',
  api: '^1',
  settings: settingsSchema,
  capabilities: [],
});
