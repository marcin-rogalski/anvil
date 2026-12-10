import type { ComponentType } from 'react';
import type { ViewDefinition } from '@anvil/sdk';
import { approvalsView } from '@anvil/approvals/view';
import { chatView } from '@anvil/chat-ui/view';
import { flowDesignerView } from '@anvil/flow-designer/view';
import { logExplorerView } from '@anvil/log-explorer/view';
import { mcpClientView } from '@anvil/mcp-client/view';

// First-party views are bundled at build time. The renderer cannot load an external
// extension's component until a runtime loader exists, so an id without a definition
// here resolves to the shell's error state instead of a component.
const firstPartyViews: readonly ViewDefinition[] = [
  logExplorerView,
  approvalsView,
  flowDesignerView,
  chatView,
  mcpClientView,
];

export function viewDefinitionFor(id: string): ViewDefinition | undefined {
  return firstPartyViews.find((view) => view.id === id);
}

export function settingsComponentFor(id: string): ComponentType | undefined {
  return firstPartyViews.find((view) => view.settings?.id === id)?.settings?.component;
}
