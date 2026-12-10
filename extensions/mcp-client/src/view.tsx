import { defineView } from '@anvil/sdk';
import { McpServersPanel } from './McpServersPanel';

// The panel has no surface of its own: the definition pairs the settings id with the
// component the renderer bundles, and the shell renders it as the settings section.
export const mcpClientView = defineView({
  id: 'mcp.client.servers',
  component: McpServersPanel,
  settings: {
    id: 'mcp.client.settings',
    component: McpServersPanel,
  },
});
